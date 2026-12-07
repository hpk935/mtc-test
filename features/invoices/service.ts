import { eq, sql } from 'drizzle-orm';
import db from '@/lib/db';
import { todayIso } from '@/lib/dates';
import { formatCurrency, roundCents } from '@/lib/utils';
import { invoices, invoiceItems, payments } from './schema';
import {
    CreditError,
    creditAppliedSql,
    drawCustomerCredit,
    getCustomerAvailableCredit,
    restoreCustomerCredit,
} from './credit';
import { orders } from '@/features/orders/schema';
import { products } from '@/features/products/schema';
import type { InvoiceStatus, PaymentMethod } from './constants';
import type { ActionResult } from '@/types';

const VALID_TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
    open: ['paid', 'voided'],
    partially_paid: ['paid', 'voided'],
    paid: ['open', 'voided'],
    voided: [],
};

export async function updateInvoiceStatusRecord(
    invoiceNumber: string,
    newStatus: InvoiceStatus,
): Promise<ActionResult> {
    // One transaction with the invoice locked first, so a payment or credit
    // applied at the same moment waits rather than landing mid-change (say,
    // between giving its credit back and voiding it).
    return db.transaction(async (tx): Promise<ActionResult> => {
        const [invoice] = await tx
            .select({
                invoiceNumber: invoices.invoiceNumber,
                invoiceStatus: invoices.invoiceStatus,
                totalAmount: invoices.totalAmount,
                amountPaid: invoices.amountPaid,
                creditApplied: creditAppliedSql,
            })
            .from(invoices)
            .where(eq(invoices.invoiceNumber, invoiceNumber))
            .for('update');

        if (!invoice) {
            return { success: false, error: 'Invoice not found.' };
        }

        // Don't void away money received. Check the amount paid, not just payment
        // rows: legacy imports and invoices marked paid by hand have none.
        // Customer credit applied doesn't count: voiding gives it back.
        const moneyReceived = roundCents(
            Number(invoice.amountPaid) - Number(invoice.creditApplied),
        );
        if (newStatus === 'voided' && moneyReceived > 0) {
            return {
                success: false,
                error: 'Cannot void an invoice that has payments recorded.',
            };
        }

        // Don't reopen a paid invoice that has payments (credit applied
        // included): reopening would wipe them off its balance.
        if (invoice.invoiceStatus === 'paid' && newStatus !== 'voided') {
            const [{ count }] = await tx
                .select({ count: sql<number>`count(*)` })
                .from(payments)
                .where(eq(payments.invoiceNumber, invoiceNumber));
            if (count > 0) {
                return {
                    success: false,
                    error: 'Cannot change status of a fully paid invoice with payment records.',
                };
            }
        }

        const current = invoice.invoiceStatus;

        if (current === newStatus) {
            return {
                success: false,
                error: `Invoice is already ${newStatus}.`,
            };
        }

        const allowed = VALID_TRANSITIONS[current];
        if (!allowed.includes(newStatus)) {
            return {
                success: false,
                error: `Cannot change status from "${current}" to "${newStatus}".`,
            };
        }

        const now = new Date();
        const today = todayIso(now);

        const updateData: Record<string, unknown> = {
            invoiceStatus: newStatus,
            updatedAt: now,
        };

        if (newStatus === 'paid') {
            updateData.amountPaid = invoice.totalAmount;
            updateData.balanceDue = '0';
            updateData.paidDate = today;
        } else if (newStatus === 'voided') {
            updateData.balanceDue = '0';
        } else if (newStatus === 'open') {
            updateData.amountPaid = '0';
            updateData.balanceDue = invoice.totalAmount;
            updateData.paidDate = null;
        }

        // Any customer credit this invoice used goes back to the overpaid
        // invoices it was drawn from. First, so the void below has the last
        // word on this invoice's balance.
        if (newStatus === 'voided') {
            await restoreCustomerCredit(tx, invoiceNumber);
        }

        // Update invoice status
        await tx
            .update(invoices)
            .set(updateData)
            .where(eq(invoices.invoiceNumber, invoiceNumber));

        // When voiding, restore inventory and void the linked order
        if (newStatus === 'voided') {
            // Read authoritative billed line items (dedupe-safe) to
            // determine how much stock to return.
            const items = await tx
                .select({
                    itemNumber: invoiceItems.itemNumber,
                    qtyShipped: invoiceItems.qtyShipped,
                    orderNumber: invoiceItems.orderNumber,
                })
                .from(invoiceItems)
                .where(eq(invoiceItems.invoiceNumber, invoiceNumber));

            // Restore qtyInStock and recalculate qtyAvailable
            for (const item of items) {
                await tx
                    .update(products)
                    .set({
                        qtyInStock: sql`${products.qtyInStock} + ${item.qtyShipped}`,
                        qtyAvailable: sql`${products.qtyInStock} + ${item.qtyShipped} - ${products.qtyCommitted}`,
                        updatedAt: now,
                    })
                    .where(eq(products.itemNumber, item.itemNumber));
            }

            // Void the linked order(s). An invoice is normally tied to a
            // single order, but iterate over the distinct set to be safe.
            const orderNumbers = Array.from(
                new Set(items.map((i) => i.orderNumber)),
            );
            for (const linkedOrderNumber of orderNumbers) {
                await tx
                    .update(orders)
                    .set({ orderStatus: 'voided', updatedAt: now })
                    .where(eq(orders.orderNumber, linkedOrderNumber));
            }
        }

        return { success: true, data: undefined };
    });
}

export async function applyPaymentRecord(
    invoiceNumber: string,
    paymentAmount: number,
    paymentDate: string,
    paymentMethod: PaymentMethod,
    paymentRef?: string,
): Promise<ActionResult> {
    // The invoice is locked first: the totals written below are worked out
    // from its payments, so a credit applied at the same moment must wait.
    return db.transaction(async (tx): Promise<ActionResult> => {
        const [invoice] = await tx
            .select({
                invoiceNumber: invoices.invoiceNumber,
                invoiceStatus: invoices.invoiceStatus,
                totalAmount: invoices.totalAmount,
            })
            .from(invoices)
            .where(eq(invoices.invoiceNumber, invoiceNumber))
            .for('update');

        if (!invoice) {
            return { success: false, error: 'Invoice not found.' };
        }

        if (
            invoice.invoiceStatus !== 'open' &&
            invoice.invoiceStatus !== 'partially_paid'
        ) {
            return {
                success: false,
                error: `Cannot apply payment to a ${invoice.invoiceStatus} invoice.`,
            };
        }

        const total = parseFloat(invoice.totalAmount);

        // 1. Insert payment record
        await tx.insert(payments).values({
            invoiceNumber,
            amount: paymentAmount.toFixed(2),
            paymentDate,
            paymentMethod,
            paymentRef: paymentRef || null,
        });

        // 2. Recalculate invoice totals from all payments
        const [{ totalPaid }] = await tx
            .select({
                totalPaid: sql<string>`coalesce(sum(${payments.amount}), 0)`,
            })
            .from(payments)
            .where(eq(payments.invoiceNumber, invoiceNumber));

        // An overpayment is kept: the balance goes negative and that
        // negative balance is the customer's credit.
        const newAmountPaid = parseFloat(totalPaid);
        const newBalanceDue = roundCents(total - newAmountPaid);
        const fullyPaid = newBalanceDue <= 0;

        await tx
            .update(invoices)
            .set({
                amountPaid: newAmountPaid.toFixed(2),
                balanceDue: newBalanceDue.toFixed(2),
                invoiceStatus: fullyPaid ? 'paid' : 'partially_paid',
                paidDate: fullyPaid ? paymentDate : null,
                updatedAt: new Date(),
            })
            .where(eq(invoices.invoiceNumber, invoiceNumber));

        return { success: true, data: undefined };
    });
}

/**
 * Applies the customer's credit (from overpaid invoices) to an invoice they
 * still owe on, bringing its balance down. The invoice total is unchanged.
 */
export async function applyCreditRecord(
    invoiceNumber: string,
    creditAmount: number,
): Promise<ActionResult> {
    const amount = roundCents(creditAmount);
    // Dated today, never backdated: aging already reported for past dates
    // stays as it was.
    const date = todayIso();

    try {
        await db.transaction(async (tx) => {
            const [invoice] = await tx
                .select({
                    customerNumber: invoices.customerNumber,
                    invoiceStatus: invoices.invoiceStatus,
                    balanceDue: invoices.balanceDue,
                })
                .from(invoices)
                .where(eq(invoices.invoiceNumber, invoiceNumber))
                .for('update');
            if (!invoice) throw new CreditError('Invoice not found.');

            if (
                invoice.invoiceStatus !== 'open' &&
                invoice.invoiceStatus !== 'partially_paid'
            ) {
                throw new CreditError(
                    `Cannot apply credit to a ${invoice.invoiceStatus} invoice.`,
                );
            }
            // Credit only pays down what's owed; more would just become
            // credit again on this invoice.
            if (amount > Number(invoice.balanceDue)) {
                throw new CreditError(
                    `Credit applied cannot be more than the balance due of ${formatCurrency(Number(invoice.balanceDue))}.`,
                );
            }
            const available = await getCustomerAvailableCredit(
                invoice.customerNumber,
                tx,
            );
            if (amount > available) {
                throw new CreditError(
                    `Credit applied cannot be more than the available credit of ${formatCurrency(available)}.`,
                );
            }

            await drawCustomerCredit(tx, {
                customerNumber: invoice.customerNumber,
                amount,
                to: invoiceNumber,
                date,
            });

            // Paid off by the credit, or partly paid: as a payment would.
            const [after] = await tx
                .select({ balanceDue: invoices.balanceDue })
                .from(invoices)
                .where(eq(invoices.invoiceNumber, invoiceNumber));
            const fullyPaid = Number(after.balanceDue) <= 0;
            await tx
                .update(invoices)
                .set({
                    invoiceStatus: fullyPaid ? 'paid' : 'partially_paid',
                    paidDate: fullyPaid ? date : null,
                })
                .where(eq(invoices.invoiceNumber, invoiceNumber));
        });
    } catch (err) {
        if (err instanceof CreditError) {
            return { success: false, error: err.message };
        }
        throw err;
    }

    return { success: true, data: undefined };
}
