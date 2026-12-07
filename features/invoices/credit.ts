// Customer credit: the negative balance left on an invoice by an overpayment.
// Everything that decides what counts as credit, how much is available, and
// how it's drawn and given back lives here.
import { and, asc, eq, isNotNull, ne, or, sql } from 'drizzle-orm';
import db from '@/lib/db';
import { roundCents } from '@/lib/utils';
import { invoices, payments } from './schema';

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A customer's invoices that hold credit: overpaid and not voided. */
function creditInvoicesOf(customerNumber: string) {
    return and(
        eq(invoices.customerNumber, customerNumber),
        ne(invoices.invoiceStatus, 'voided'),
        sql`${invoices.balanceDue} < 0`,
    );
}

/**
 * The part of an invoice's amount paid that is customer credit applied to
 * it, for selecting alongside `invoices` columns.
 */
export const creditAppliedSql = sql<string>`(
    select coalesce(sum(${payments.amount}), 0) from ${payments}
    where ${payments.invoiceNumber} = ${invoices.invoiceNumber}
        and ${payments.creditFromInvoiceNumber} is not null)`;

/** Credit a customer can still spend: what their overpaid invoices hold. */
export async function getCustomerAvailableCredit(
    customerNumber: string,
    executor: typeof db | Tx = db,
): Promise<number> {
    const [credit] = await executor
        .select({
            total: sql<string>`coalesce(sum(-${invoices.balanceDue}), 0)`,
        })
        .from(invoices)
        .where(creditInvoicesOf(customerNumber));
    return Math.max(0, roundCents(Number(credit.total)));
}

/**
 * Moves `change` dollars into an invoice's amount paid (or out of it, when
 * negative), with the balance due moving the opposite way.
 */
async function changeAmountPaid(tx: Tx, invoiceNumber: string, change: number) {
    const amount = change.toFixed(2);
    await tx
        .update(invoices)
        .set({
            amountPaid: sql`${invoices.amountPaid} + ${amount}`,
            balanceDue: sql`${invoices.balanceDue} - ${amount}`,
            updatedAt: new Date(),
        })
        .where(eq(invoices.invoiceNumber, invoiceNumber));
}

/** A reason credit can't be applied, safe to show the user. */
export class CreditError extends Error {}

/**
 * Pays `amount` of the invoice `to` with the customer's credit, drawn from
 * their overpaid invoices oldest first. Each draw is a pair of payment rows
 * dated `date`: negative on the overpaid invoice (its balance moves back
 * toward $0) and positive on `to` (its balance comes down). Balances stay
 * total − payments, so the as-of-date aging still lines up. Throws a
 * CreditError if the customer no longer has enough credit.
 */
export async function drawCustomerCredit(
    tx: Tx,
    draw: {
        customerNumber: string;
        amount: number;
        to: string;
        date: string;
    },
) {
    let remaining = roundCents(draw.amount);
    if (remaining <= 0) return;

    const credits = await tx
        .select({
            invoiceNumber: invoices.invoiceNumber,
            balanceDue: invoices.balanceDue,
        })
        .from(invoices)
        .where(creditInvoicesOf(draw.customerNumber))
        .orderBy(asc(invoices.invoiceDate), asc(invoices.invoiceNumber))
        .for('update');

    for (const credit of credits) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, -Number(credit.balanceDue));
        await tx.insert(payments).values([
            {
                invoiceNumber: credit.invoiceNumber,
                amount: (-take).toFixed(2),
                paymentDate: draw.date,
                paymentRef: `Credit used on invoice ${draw.to}`,
                appliedToInvoiceNumber: draw.to,
            },
            {
                invoiceNumber: draw.to,
                amount: take.toFixed(2),
                paymentDate: draw.date,
                paymentRef: `Credit from invoice ${credit.invoiceNumber}`,
                creditFromInvoiceNumber: credit.invoiceNumber,
            },
        ]);
        await changeAmountPaid(tx, credit.invoiceNumber, -take);
        await changeAmountPaid(tx, draw.to, take);
        remaining = roundCents(remaining - take);
    }

    if (remaining > 0) {
        throw new CreditError(
            'The customer no longer has enough credit available.',
        );
    }
}

/**
 * Undoes every credit draw that paid `to` (when that invoice is voided): the
 * credit goes back to the overpaid invoices it came from, and `to` no longer
 * counts it as paid. Also covers invoices from before credit moved to
 * invoicing, which took it as a discount and so only have the draw rows.
 */
export async function restoreCustomerCredit(tx: Tx, to: string) {
    const rows = await tx
        .delete(payments)
        .where(
            or(
                eq(payments.appliedToInvoiceNumber, to),
                and(
                    eq(payments.invoiceNumber, to),
                    isNotNull(payments.creditFromInvoiceNumber),
                ),
            ),
        )
        .returning({
            invoiceNumber: payments.invoiceNumber,
            amount: payments.amount,
        });

    for (const row of rows) {
        // Deleting a payment row takes its amount back out of amount paid.
        await changeAmountPaid(tx, row.invoiceNumber, -Number(row.amount));
    }
}
