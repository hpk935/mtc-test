export const INVOICE_STATUSES = [
    'open',
    'paid',
    'partially_paid',
    'voided',
] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const PAYMENT_METHODS = [
    'credit_card',
    'check',
    'cash',
    'wire',
    'other',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
    credit_card: 'Credit Card',
    check: 'Check',
    cash: 'Cash',
    wire: 'Wire',
    other: 'Other',
};
