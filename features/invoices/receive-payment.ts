import { formatCurrency, roundCents } from '@/lib/utils';

// One payment (say, a check) spread across several of a customer's
// invoices: how it's split and checked. Pure, so the dialog and the server
// (receivePaymentRecord in service.ts) apply the same rules.

/**
 * The newest of the invoices a payment is spread across (latest date, then
 * highest number): what's left of the payment is kept on it, as customer
 * credit. The same order the open-invoice list uses, oldest first.
 */
export function newestInvoice<
    T extends { invoiceNumber: string; invoiceDate: string },
>(invoices: T[]): T | undefined {
    return invoices.reduce<T | undefined>(
        (newest, inv) =>
            !newest ||
            inv.invoiceDate > newest.invoiceDate ||
            (inv.invoiceDate === newest.invoiceDate &&
                inv.invoiceNumber > newest.invoiceNumber)
                ? inv
                : newest,
        undefined,
    );
}

/**
 * Splits a payment across invoices given oldest first: each is paid in full
 * while the payment lasts, the one where it runs out is part-paid, and those
 * after it get nothing. Anything beyond every balance is left unallocated
 * (it becomes customer credit when saved).
 */
export function allocateOldestFirst(
    paymentAmount: number,
    balances: number[],
): number[] {
    let remaining = roundCents(paymentAmount) || 0;
    return balances.map((balance) => {
        const amount = roundCents(Math.max(0, Math.min(remaining, balance)));
        remaining = roundCents(remaining - amount);
        return amount;
    });
}

/**
 * Checks how a payment is split across invoices (`amounts[i]` on
 * `invoices[i]`): what's applied, what's left over, which invoice keeps the
 * leftover as credit, and why it can't be saved, if it can't. The dialog
 * shows these as the user types; the server checks again against the
 * invoices as they are when saving.
 */
export function checkPaymentSplit(
    paymentAmount: number,
    invoices: {
        invoiceNumber: string;
        invoiceDate: string;
        balanceDue: string;
    }[],
    amounts: number[],
) {
    const errors: string[] = [];
    const applied = roundCents(amounts.reduce((sum, a) => sum + a, 0));
    const unapplied = roundCents(paymentAmount - applied);

    if (amounts.some((a) => a < 0)) {
        errors.push('Invoice amounts cannot be negative.');
    }
    invoices.forEach((inv, i) => {
        if (amounts[i] > Number(inv.balanceDue)) {
            errors.push(
                `Payment on invoice ${inv.invoiceNumber} cannot be more than its balance due of ${formatCurrency(Number(inv.balanceDue))}.`,
            );
        }
    });
    if (unapplied < 0) {
        errors.push(
            `The invoice amounts add up to ${formatCurrency(applied)}, more than the payment of ${formatCurrency(paymentAmount)}.`,
        );
    }

    // The leftover is credit only beyond the newest invoice's whole
    // balance; before that, it would just pay more of it than chosen.
    const newest = newestInvoice(invoices.filter((_, i) => amounts[i] > 0));
    let creditInvoice: string | undefined;
    if (unapplied > 0 && newest) {
        const i = invoices.indexOf(newest);
        if (amounts[i] < Number(newest.balanceDue)) {
            errors.push(
                `${formatCurrency(unapplied)} of the payment is not applied. Apply it to the invoices, or pay invoice ${newest.invoiceNumber} in full so the rest is kept as customer credit.`,
            );
        } else {
            creditInvoice = newest.invoiceNumber;
        }
    }

    return { applied, unapplied, creditInvoice, errors };
}
