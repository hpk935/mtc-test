import { asc, eq, inArray, sql } from 'drizzle-orm';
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
    type Tx,
} from './credit';
import { checkPaymentSplit } from './receive-payment';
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

        await recordPayment(tx, invoice, {
            amount: paymentAmount,
            paymentDate,
            paymentMethod,
            paymentRef,
        });

        return { success: true, data: undefined };
    });
}

/**
 * Saves one payment on an invoice (already locked and checked by the
 * caller), then works out its amount paid, balance due and status again from
 * all of its payments.
 */
async function recordPayment(
    tx: Tx,
    invoice: { invoiceNumber: string; totalAmount: string },
    payment: {
        amount: number;
        paymentDate: string;
        paymentMethod: PaymentMethod;
        paymentRef?: string;
    },
) {
    const { invoiceNumber } = invoice;

    await tx.insert(payments).values({
        invoiceNumber,
        amount: payment.amount.toFixed(2),
        paymentDate: payment.paymentDate,
        paymentMethod: payment.paymentMethod,
        paymentRef: payment.paymentRef || null,
    });

    const [{ totalPaid }] = await tx
        .select({
            totalPaid: sql<string>`coalesce(sum(${payments.amount}), 0)`,
        })
        .from(payments)
        .where(eq(payments.invoiceNumber, invoiceNumber));

    // An overpayment is kept: the balance goes negative and that
    // negative balance is the customer's credit.
    const newAmountPaid = parseFloat(totalPaid);
    const newBalanceDue = roundCents(
        parseFloat(invoice.totalAmount) - newAmountPaid,
    );
    const fullyPaid = newBalanceDue <= 0;

    await tx
        .update(invoices)
        .set({
            amountPaid: newAmountPaid.toFixed(2),
            balanceDue: newBalanceDue.toFixed(2),
            invoiceStatus: fullyPaid ? 'paid' : 'partially_paid',
            paidDate: fullyPaid ? payment.paymentDate : null,
            updatedAt: new Date(),
        })
        .where(eq(invoices.invoiceNumber, invoiceNumber));
}

/** A reason a payment can't be saved, safe to show the user. */
class PaymentError extends Error {}

/**
 * One payment from a customer (say, a check) spread across several of
 * their invoices: one payment row per invoice, all with the same date,
 * method and reference. Saves every row or none.
 */
export async function receivePaymentRecord(receipt: {
    customerNumber: string;
    paymentAmount: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    paymentRef?: string;
    lines: { invoiceNumber: string; amount: number }[];
}): Promise<ActionResult> {
    const amountFor = new Map(
        receipt.lines
            .map((l) => [l.invoiceNumber, roundCents(l.amount)] as const)
            .filter(([, amount]) => amount > 0),
    );
    if (amountFor.size === 0) {
        return {
            success: false,
            error: 'Enter an amount for at least one invoice.',
        };
    }

    try {
        await db.transaction(async (tx) => {
            // Locked in invoice-number order, so two payments taking some
            // of the same invoices wait for each other instead of
            // deadlocking.
            const locked = await tx
                .select({
                    invoiceNumber: invoices.invoiceNumber,
                    customerNumber: invoices.customerNumber,
                    invoiceDate: invoices.invoiceDate,
                    invoiceStatus: invoices.invoiceStatus,
                    totalAmount: invoices.totalAmount,
                    balanceDue: invoices.balanceDue,
                })
                .from(invoices)
                .where(inArray(invoices.invoiceNumber, [...amountFor.keys()]))
                .orderBy(asc(invoices.invoiceNumber))
                .for('update');

            // Every check comes before the first row is saved.
            for (const invoiceNumber of amountFor.keys()) {
                const invoice = locked.find(
                    (i) => i.invoiceNumber === invoiceNumber,
                );
                if (
                    !invoice ||
                    invoice.customerNumber !== receipt.customerNumber
                ) {
                    throw new PaymentError(
                        `Invoice ${invoiceNumber} is not one of this customer's invoices.`,
                    );
                }
                if (
                    invoice.invoiceStatus !== 'open' &&
                    invoice.invoiceStatus !== 'partially_paid'
                ) {
                    throw new PaymentError(
                        `Cannot apply payment to invoice ${invoiceNumber}: it is ${invoice.invoiceStatus}.`,
                    );
                }
            }
            // The split is checked against the balances as they are now:
            // another payment or credit may have brought one down since the
            // amounts were chosen.
            const split = checkPaymentSplit(
                receipt.paymentAmount,
                locked,
                locked.map((inv) => amountFor.get(inv.invoiceNumber)!),
            );
            if (split.errors.length > 0) {
                throw new PaymentError(split.errors[0]);
            }

            // What's left over stays with the newest invoice paid, as an
            // overpayment: customer credit.
            if (split.creditInvoice) {
                amountFor.set(
                    split.creditInvoice,
                    roundCents(
                        amountFor.get(split.creditInvoice)! + split.unapplied,
                    ),
                );
            }

            for (const invoice of locked) {
                await recordPayment(tx, invoice, {
                    amount: amountFor.get(invoice.invoiceNumber)!,
                    paymentDate: receipt.paymentDate,
                    paymentMethod: receipt.paymentMethod,
                    paymentRef: receipt.paymentRef,
                });
            }
        });
    } catch (err) {
        if (err instanceof PaymentError) {
            return { success: false, error: err.message };
        }
        throw err;
    }

    return { success: true, data: undefined };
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
