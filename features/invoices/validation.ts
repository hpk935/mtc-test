import { z } from 'zod/v4';
import { INVOICE_STATUSES, PAYMENT_METHODS } from './constants';

export const updateInvoiceStatusSchema = z.object({
    invoiceNumber: z.string().min(1, 'Invoice number is required.'),
    status: z.enum(INVOICE_STATUSES),
});

export type UpdateInvoiceStatusInput = z.infer<
    typeof updateInvoiceStatusSchema
>;

// The fields of a payment received, shared by Apply Payment (one invoice)
// and Receive Payment (several).
const paymentFields = {
    paymentAmount: z
        .string()
        .min(1, 'Payment amount is required.')
        .refine(
            (v) => {
                const n = parseFloat(v);
                return !isNaN(n) && n > 0;
            },
            { message: 'Payment amount must be greater than zero.' },
        ),
    paymentDate: z
        .string()
        .min(1, 'Payment date is required.')
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format.'),
    paymentMethod: z.enum(PAYMENT_METHODS, {
        message: 'Payment method is required.',
    }),
};

export const applyPaymentSchema = z.object({
    invoiceNumber: z.string().min(1, 'Invoice number is required.'),
    ...paymentFields,
    paymentRef: z.string().optional(),
});

export type ApplyPaymentInput = z.infer<typeof applyPaymentSchema>;

export const receivePaymentSchema = z.object({
    customerNumber: z.string().min(1, 'Customer number is required.'),
    ...paymentFields,
    paymentRef: z.string().max(50).optional(),
    // How much of the payment goes on each invoice.
    lines: z
        .array(
            z.object({
                invoiceNumber: z.string().min(1),
                amount: z.string().refine(
                    (v) => {
                        const n = parseFloat(v || '0');
                        return !isNaN(n) && n >= 0;
                    },
                    { message: 'Invoice amounts cannot be negative.' },
                ),
            }),
        )
        .min(1, 'Enter an amount for at least one invoice.')
        .refine(
            (lines) =>
                new Set(lines.map((l) => l.invoiceNumber)).size ===
                lines.length,
            { message: 'Each invoice can only be listed once.' },
        ),
});

// As the form sends it: the method is checked by the schema, not the type.
export type ReceivePaymentInput = Omit<
    z.input<typeof receivePaymentSchema>,
    'paymentMethod'
> & { paymentMethod: string };

export const applyCreditSchema = z.object({
    invoiceNumber: z.string().min(1, 'Invoice number is required.'),
    creditAmount: z
        .string()
        .min(1, 'Credit amount is required.')
        .refine(
            (v) => {
                const n = parseFloat(v);
                return !isNaN(n) && n > 0;
            },
            { message: 'Credit amount must be greater than zero.' },
        ),
    // No date: credit is dated the day it's applied, so aging already
    // reported for past dates doesn't change.
});

export type ApplyCreditInput = z.infer<typeof applyCreditSchema>;
