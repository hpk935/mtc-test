import { z } from 'zod';

const nonEmpty = (v: unknown) =>
    typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;

const pageSchema = z
    .string()
    .optional()
    .transform((v) => {
        const n = Number(v);
        return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
    });

/**
 * Aging by Salesperson — filters.
 */
export const agingBySalespersonFiltersSchema = z.object({
    territory: z.preprocess(nonEmpty, z.string().optional()),
    salesperson: z.preprocess(nonEmpty, z.string().optional()),
    page: pageSchema,
});
export type AgingBySalespersonFilters = z.infer<
    typeof agingBySalespersonFiltersSchema
>;

/** A real YYYY-MM-DD date; anything else (a hand-edited URL, Feb 31)
 * counts as unset. */
const isoDate = z.preprocess((v) => {
    if (typeof v !== 'string') return undefined;
    const date = v.trim();
    const parsed = new Date(`${date}T00:00:00Z`);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === date
        ? date
        : undefined;
}, z.string().optional());

/**
 * Payment Receipts — filters.
 */
export const paymentReceiptsFiltersSchema = z.object({
    startDate: isoDate,
    endDate: isoDate,
    page: pageSchema,
});
export type PaymentReceiptsFilters = z.infer<
    typeof paymentReceiptsFiltersSchema
>;

export const COMMISSION_DATE_BY = ['invoice', 'paid'] as const;
/** Which date the period is on: when invoiced, or when paid in full. */
export type CommissionDateBy = (typeof COMMISSION_DATE_BY)[number];

/** How a commission period reads, e.g. "Paid in full Nov 1 – Nov 30". */
export const COMMISSION_PERIOD_LABEL: Record<CommissionDateBy, string> = {
    invoice: 'Invoiced',
    paid: 'Paid in full',
};

/**
 * Commission Report — filters.
 */
export const commissionReportFiltersSchema = z.object({
    salesperson: z.preprocess(nonEmpty, z.string().optional()),
    dateBy: z.enum(COMMISSION_DATE_BY).catch('invoice'),
    startDate: isoDate,
    endDate: isoDate,
    page: pageSchema,
});
export type CommissionReportFilters = z.infer<
    typeof commissionReportFiltersSchema
>;
