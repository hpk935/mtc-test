// Printed invoice pages: each page is its own sheet with the whole header
// (letterhead, Sold To / Ship To, order details) above its lines.

/**
 * Lines on a printed page. Leaves room under the tallest header (a second
 * address line, wrapped order details) for about three descriptions long
 * enough to wrap (over ~55 characters).
 */
export const INVOICE_LINES_PER_PAGE = 16;

interface ShippingShape {
    shippingNote: string | null;
    trackingNumber: string | null;
}

interface InvoiceTotalsShape extends ShippingShape {
    salesTaxAmount: string;
    creditAmount: string;
    amountPaid: string;
    creditApplied: string | number;
}

/** Lines the shipping box takes: one per row plus its border, or none. */
function shippingLines(invoice: ShippingShape): number {
    const rows =
        (invoice.shippingNote ? invoice.shippingNote.split('\n').length : 0) +
        (invoice.trackingNumber ? 1 : 0);
    return rows > 0 ? rows + 1 : 0;
}

/**
 * Lines the last page gives up for the shipping note, policies and totals:
 * the policies take 5, beside totals that take 4 plus one for each optional
 * row and one for the Please Pay row under a payment.
 */
export function totalsLines(invoice: InvoiceTotalsShape): number {
    const amountPaid = Number(invoice.amountPaid);
    const creditApplied = Number(invoice.creditApplied);
    const optionalRows = [
        Number(invoice.salesTaxAmount) > 0,
        Number(invoice.creditAmount) > 0,
        amountPaid > 0 && creditApplied > 0,
        amountPaid - creditApplied > 0,
    ].filter(Boolean).length;
    // Sales Amount, Freight and Total.
    const totals = 4 + optionalRows + (amountPaid > 0 ? 1 : 0);

    return Math.max(5, totals) + shippingLines(invoice);
}

/**
 * The lines split into printed pages: full pages of INVOICE_LINES_PER_PAGE,
 * then a last page that also keeps `reservedLines` for the totals. The
 * totals never print on a page of their own, and an invoice with no lines
 * still prints one page.
 */
export function invoicePages<T>(lines: T[], reservedLines: number): T[][] {
    const lastPageLines = Math.max(1, INVOICE_LINES_PER_PAGE - reservedLines);
    const pages: T[][] = [];
    let start = 0;
    while (lines.length - start > lastPageLines) {
        // Leave at least one line for the last page.
        const take = Math.min(INVOICE_LINES_PER_PAGE, lines.length - start - 1);
        pages.push(lines.slice(start, start + take));
        start += take;
    }
    pages.push(lines.slice(start));
    return pages;
}

/**
 * The packing list's lines split into printed pages, as the invoice's are.
 * Its last page keeps 3 lines for the line and unit count and the
 * received-by line, and room for the shipping box.
 */
export function packingListPages<T>(lines: T[], invoice: ShippingShape): T[][] {
    return invoicePages(lines, 3 + shippingLines(invoice));
}
