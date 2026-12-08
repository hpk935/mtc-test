import {
    and,
    asc,
    count,
    desc,
    eq,
    gte,
    isNull,
    lte,
    ne,
    or,
    sql,
} from 'drizzle-orm';
import db from '@/lib/db';
import { todayIso } from '@/lib/dates';
import { roundCents } from '@/lib/utils';
import { customers } from '@/features/customers/schema';
import { invoices, payments } from '@/features/invoices/schema';
import type { PaymentMethod } from '@/features/invoices/constants';
import { users } from '@/features/users/schema';
import {
    getMtdRange,
    getPeriodRange,
    getYtdRange,
    periodOrMonthToDate,
} from '../service';
import type { CommissionDateBy } from './validation';

export type AgingBySalespersonFilters = {
    territory?: string;
    salesperson?: string;
    page?: number;
    pageSize?: number;
};

const AGING_SALES_PAGE_SIZE = 100;

/**
 * Aggregate aging (AR) and sales totals grouped by salesperson.
 * Aging is bucketed on days past due relative to `coalesce(due_date, invoice_date)`.
 * MTD / YTD / L12M sales are sums of invoice totals (excluding voided) in their windows.
 */
export async function getAgingBySalesperson(
    filters: AgingBySalespersonFilters,
) {
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = filters.pageSize ?? AGING_SALES_PAGE_SIZE;
    const offset = (page - 1) * pageSize;

    const asOfIso = todayIso();
    const now = new Date(`${asOfIso}T00:00:00Z`);
    const { startDate: mtdStart } = getMtdRange(now);
    const { startDate: ytdStart } = getYtdRange(now);
    const { startDate: l12mStart } = getPeriodRange('12m', now);

    const territoryFilter = filters.territory
        ? eq(invoices.territoryCode, filters.territory)
        : undefined;
    const salespersonFilter = filters.salesperson
        ? eq(invoices.salespersonCode, filters.salesperson)
        : undefined;

    const ref = sql`coalesce(${invoices.dueDate}, ${invoices.invoiceDate})`;

    // Aging aggregation per salesperson (rows with a balance, credits net in).
    const agingAgg = db
        .select({
            salespersonCode: invoices.salespersonCode,
            current:
                sql<string>`coalesce(sum(${invoices.balanceDue}) filter (where (${asOfIso}::date - ${ref}) <= 0), 0)`.as(
                    'current',
                ),
            d1_30: sql<string>`coalesce(sum(${invoices.balanceDue}) filter (where (${asOfIso}::date - ${ref}) between 1 and 30), 0)`.as(
                'd1_30',
            ),
            d31_60: sql<string>`coalesce(sum(${invoices.balanceDue}) filter (where (${asOfIso}::date - ${ref}) between 31 and 60), 0)`.as(
                'd31_60',
            ),
            d61_90: sql<string>`coalesce(sum(${invoices.balanceDue}) filter (where (${asOfIso}::date - ${ref}) between 61 and 90), 0)`.as(
                'd61_90',
            ),
            d90_plus:
                sql<string>`coalesce(sum(${invoices.balanceDue}) filter (where (${asOfIso}::date - ${ref}) > 90), 0)`.as(
                    'd90_plus',
                ),
            balanceDue:
                sql<string>`coalesce(sum(${invoices.balanceDue}), 0)`.as(
                    'balance_due',
                ),
            openInvoiceCount:
                sql<number>`count(*) filter (where ${invoices.balanceDue} > 0)`.as(
                    'open_invoice_count',
                ),
            customerCount:
                sql<number>`count(distinct ${invoices.customerNumber}) filter (where ${invoices.balanceDue} > 0)`.as(
                    'aging_customer_count',
                ),
        })
        .from(invoices)
        .where(
            and(
                // Non-zero: a negative balance is a customer credit and nets in.
                sql`${invoices.balanceDue} <> 0`,
                territoryFilter,
                salespersonFilter,
            ),
        )
        .groupBy(invoices.salespersonCode)
        .as('aging_agg');

    // Sales windows per salesperson.
    const salesAgg = db
        .select({
            salespersonCode: invoices.salespersonCode,
            mtd: sql<string>`coalesce(sum(${invoices.totalAmount}) filter (where ${invoices.invoiceDate} >= ${mtdStart} and ${invoices.invoiceDate} <= ${asOfIso}), 0)`.as(
                'mtd',
            ),
            ytd: sql<string>`coalesce(sum(${invoices.totalAmount}) filter (where ${invoices.invoiceDate} >= ${ytdStart} and ${invoices.invoiceDate} <= ${asOfIso}), 0)`.as(
                'ytd',
            ),
            l12m: sql<string>`coalesce(sum(${invoices.totalAmount}) filter (where ${invoices.invoiceDate} >= ${l12mStart} and ${invoices.invoiceDate} <= ${asOfIso}), 0)`.as(
                'l12m',
            ),
            salesCustomerCount:
                sql<number>`count(distinct ${invoices.customerNumber}) filter (where ${invoices.invoiceDate} >= ${l12mStart} and ${invoices.invoiceDate} <= ${asOfIso})`.as(
                    'sales_customer_count',
                ),
        })
        .from(invoices)
        .where(
            and(
                ne(invoices.invoiceStatus, 'voided'),
                gte(invoices.invoiceDate, l12mStart),
                lte(invoices.invoiceDate, asOfIso),
                territoryFilter,
                salespersonFilter,
            ),
        )
        .groupBy(invoices.salespersonCode)
        .as('sales_agg');

    // Base: active salespeople + any salesperson that has aging or sales activity.
    // When a specific salesperson is selected, scope to just that one.
    const baseSalespeople = db
        .select({ employeeId: users.employeeId })
        .from(users)
        .where(
            and(
                filters.salesperson
                    ? eq(users.employeeId, filters.salesperson)
                    : undefined,
                or(
                    eq(users.isActive, true),
                    sql`${users.employeeId} in (select salesperson_code from ${agingAgg})`,
                    sql`${users.employeeId} in (select salesperson_code from ${salesAgg})`,
                ),
            ),
        )
        .as('base_sales');

    const salespersonName = sql<string>`${users.firstName} || ' ' || ${users.lastName}`;

    const [rows, [countRow], [totalsRow]] = await Promise.all([
        db
            .select({
                salespersonCode: users.employeeId,
                salespersonName,
                isActive: users.isActive,
                current: sql<string>`coalesce(${agingAgg.current}, 0)`,
                d1_30: sql<string>`coalesce(${agingAgg.d1_30}, 0)`,
                d31_60: sql<string>`coalesce(${agingAgg.d31_60}, 0)`,
                d61_90: sql<string>`coalesce(${agingAgg.d61_90}, 0)`,
                d90_plus: sql<string>`coalesce(${agingAgg.d90_plus}, 0)`,
                balanceDue: sql<string>`coalesce(${agingAgg.balanceDue}, 0)`,
                openInvoiceCount: sql<number>`coalesce(${agingAgg.openInvoiceCount}, 0)`,
                agingCustomerCount: sql<number>`coalesce(${agingAgg.customerCount}, 0)`,
                mtd: sql<string>`coalesce(${salesAgg.mtd}, 0)`,
                ytd: sql<string>`coalesce(${salesAgg.ytd}, 0)`,
                l12m: sql<string>`coalesce(${salesAgg.l12m}, 0)`,
                salesCustomerCount: sql<number>`coalesce(${salesAgg.salesCustomerCount}, 0)`,
            })
            .from(baseSalespeople)
            .innerJoin(users, eq(users.employeeId, baseSalespeople.employeeId))
            .leftJoin(agingAgg, eq(agingAgg.salespersonCode, users.employeeId))
            .leftJoin(salesAgg, eq(salesAgg.salespersonCode, users.employeeId))
            .orderBy(
                desc(sql`coalesce(${agingAgg.balanceDue}, 0)`),
                asc(users.lastName),
                asc(users.firstName),
            )
            .limit(pageSize)
            .offset(offset),
        db.select({ total: count() }).from(baseSalespeople),
        db
            .select({
                totalAR: sql<string>`coalesce(sum(coalesce(${agingAgg.balanceDue}, 0)), 0)`,
                current: sql<string>`coalesce(sum(coalesce(${agingAgg.current}, 0)), 0)`,
                pastDue: sql<string>`coalesce(sum(coalesce(${agingAgg.d1_30}, 0) + coalesce(${agingAgg.d31_60}, 0) + coalesce(${agingAgg.d61_90}, 0) + coalesce(${agingAgg.d90_plus}, 0)), 0)`,
                mtd: sql<string>`coalesce(sum(coalesce(${salesAgg.mtd}, 0)), 0)`,
                ytd: sql<string>`coalesce(sum(coalesce(${salesAgg.ytd}, 0)), 0)`,
                l12m: sql<string>`coalesce(sum(coalesce(${salesAgg.l12m}, 0)), 0)`,
                salespersonCount: sql<number>`count(*) filter (where coalesce(${agingAgg.balanceDue}, 0) > 0 or coalesce(${salesAgg.l12m}, 0) > 0)`,
            })
            .from(baseSalespeople)
            .innerJoin(users, eq(users.employeeId, baseSalespeople.employeeId))
            .leftJoin(agingAgg, eq(agingAgg.salespersonCode, users.employeeId))
            .leftJoin(salesAgg, eq(salesAgg.salespersonCode, users.employeeId)),
    ]);

    return {
        asOfDate: asOfIso,
        rows,
        stats: {
            totalAR: Number(totalsRow?.totalAR ?? 0),
            current: Number(totalsRow?.current ?? 0),
            pastDue: Number(totalsRow?.pastDue ?? 0),
            mtd: Number(totalsRow?.mtd ?? 0),
            ytd: Number(totalsRow?.ytd ?? 0),
            l12m: Number(totalsRow?.l12m ?? 0),
            salespersonCount: Number(totalsRow?.salespersonCount ?? 0),
        },
        page,
        pageSize,
        totalCount: Number(countRow?.total ?? 0),
        totalPages: Math.max(
            1,
            Math.ceil(Number(countRow?.total ?? 0) / pageSize),
        ),
    };
}

export type AgingBySalespersonRow = Awaited<
    ReturnType<typeof getAgingBySalesperson>
>['rows'][number];

/** Salespeople (active + any with invoice activity) used for filter options. */
export async function getSalespersonOptions(): Promise<
    Array<{ employeeId: string; name: string }>
> {
    const rows = await db
        .select({
            employeeId: users.employeeId,
            firstName: users.firstName,
            lastName: users.lastName,
            isActive: users.isActive,
        })
        .from(users)
        .where(
            or(
                eq(users.isActive, true),
                sql`${users.employeeId} in (select distinct ${invoices.salespersonCode} from ${invoices})`,
            ),
        )
        .orderBy(asc(users.lastName), asc(users.firstName));
    return rows.map((r) => ({
        employeeId: r.employeeId,
        name: `${r.firstName} ${r.lastName}${r.isActive ? '' : ' (inactive)'}`,
    }));
}

// -----------------------------------------------------------------------------
// Salesperson Aging Detail — open invoices grouped by customer for one rep.
// -----------------------------------------------------------------------------

export type SalespersonAgingDetailFilters = {
    employeeId: string;
    territory?: string;
    page?: number;
    pageSize?: number;
};

/** Customers (not invoices) per page — a customer's invoices never split. */
const AGING_DETAIL_PAGE_SIZE = 25;

export async function findSalespersonByEmployeeId(employeeId: string) {
    const [row] = await db
        .select({
            employeeId: users.employeeId,
            firstName: users.firstName,
            lastName: users.lastName,
            email: users.email,
            isActive: users.isActive,
        })
        .from(users)
        .where(eq(users.employeeId, employeeId))
        .limit(1);
    return row ?? null;
}

export async function getSalespersonAgingDetail(
    filters: SalespersonAgingDetailFilters,
) {
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = filters.pageSize ?? AGING_DETAIL_PAGE_SIZE;

    const asOfIso = todayIso();
    const now = new Date(`${asOfIso}T00:00:00Z`);
    const { startDate: mtdStart } = getMtdRange(now);
    const { startDate: ytdStart } = getYtdRange(now);
    const { startDate: l12mStart } = getPeriodRange('12m', now);

    const ref = sql`coalesce(${invoices.dueDate}, ${invoices.invoiceDate})`;
    const territoryFilter = filters.territory
        ? eq(invoices.territoryCode, filters.territory)
        : undefined;

    // Open invoices and credits for this rep (balance ≠ 0), with aging
    // bucket flags.
    const openInvoices = await db
        .select({
            invoiceNumber: invoices.invoiceNumber,
            orderNumber: invoices.orderNumber,
            customerNumber: invoices.customerNumber,
            customerName: customers.customerName,
            primaryContactName: customers.primaryContactName,
            mainPhone: customers.mainPhone,
            termCode: customers.termCode,
            territoryCode: invoices.territoryCode,
            invoiceDate: invoices.invoiceDate,
            dueDate: invoices.dueDate,
            totalAmount: invoices.totalAmount,
            amountPaid: invoices.amountPaid,
            balanceDue: invoices.balanceDue,
            invoiceStatus: invoices.invoiceStatus,
            daysPastDue: sql<number>`(${asOfIso}::date - ${ref})::int`,
        })
        .from(invoices)
        .innerJoin(
            customers,
            eq(customers.customerNumber, invoices.customerNumber),
        )
        .where(
            and(
                eq(invoices.salespersonCode, filters.employeeId),
                sql`${invoices.balanceDue} <> 0`,
                territoryFilter,
            ),
        )
        .orderBy(asc(customers.customerNumber), asc(invoices.invoiceDate));

    // Sales totals (MTD/YTD/L12M) for this rep.
    const [salesRow] = await db
        .select({
            mtd: sql<string>`coalesce(sum(${invoices.totalAmount}) filter (where ${invoices.invoiceDate} >= ${mtdStart} and ${invoices.invoiceDate} <= ${asOfIso}), 0)`,
            ytd: sql<string>`coalesce(sum(${invoices.totalAmount}) filter (where ${invoices.invoiceDate} >= ${ytdStart} and ${invoices.invoiceDate} <= ${asOfIso}), 0)`,
            l12m: sql<string>`coalesce(sum(${invoices.totalAmount}) filter (where ${invoices.invoiceDate} >= ${l12mStart} and ${invoices.invoiceDate} <= ${asOfIso}), 0)`,
            invoiceCount: sql<number>`count(*) filter (where ${invoices.invoiceDate} >= ${l12mStart} and ${invoices.invoiceDate} <= ${asOfIso})`,
        })
        .from(invoices)
        .where(
            and(
                eq(invoices.salespersonCode, filters.employeeId),
                ne(invoices.invoiceStatus, 'voided'),
                gte(invoices.invoiceDate, l12mStart),
                lte(invoices.invoiceDate, asOfIso),
                territoryFilter,
            ),
        );

    // Group open invoices by customer and compute buckets.
    type InvoiceRow = (typeof openInvoices)[number];
    type CustomerGroup = {
        customerNumber: string;
        customerName: string;
        primaryContactName: string;
        mainPhone: string;
        termCode: string;
        territoryCode: string;
        invoices: (InvoiceRow & {
            current: number;
            d1_30: number;
            d31_60: number;
            d61_90: number;
            d90_plus: number;
        })[];
        current: number;
        d1_30: number;
        d31_60: number;
        d61_90: number;
        d90_plus: number;
        balanceDue: number;
    };

    const groupsMap = new Map<string, CustomerGroup>();
    for (const row of openInvoices) {
        const days = Number(row.daysPastDue ?? 0);
        const balance = Number(row.balanceDue);
        const bucket = {
            current: days <= 0 ? balance : 0,
            d1_30: days >= 1 && days <= 30 ? balance : 0,
            d31_60: days >= 31 && days <= 60 ? balance : 0,
            d61_90: days >= 61 && days <= 90 ? balance : 0,
            d90_plus: days > 90 ? balance : 0,
        };

        let group = groupsMap.get(row.customerNumber);
        if (!group) {
            group = {
                customerNumber: row.customerNumber,
                customerName: row.customerName,
                primaryContactName: row.primaryContactName,
                mainPhone: row.mainPhone,
                termCode: row.termCode,
                territoryCode: row.territoryCode,
                invoices: [],
                current: 0,
                d1_30: 0,
                d31_60: 0,
                d61_90: 0,
                d90_plus: 0,
                balanceDue: 0,
            };
            groupsMap.set(row.customerNumber, group);
        }

        group.invoices.push({ ...row, ...bucket });
        group.current += bucket.current;
        group.d1_30 += bucket.d1_30;
        group.d31_60 += bucket.d31_60;
        group.d61_90 += bucket.d61_90;
        group.d90_plus += bucket.d90_plus;
        group.balanceDue += balance;
    }

    const groups = Array.from(groupsMap.values()).sort(
        (a, b) => b.balanceDue - a.balanceDue,
    );

    const totals = groups.reduce(
        (acc, g) => ({
            current: acc.current + g.current,
            d1_30: acc.d1_30 + g.d1_30,
            d31_60: acc.d31_60 + g.d31_60,
            d61_90: acc.d61_90 + g.d61_90,
            d90_plus: acc.d90_plus + g.d90_plus,
            balanceDue: acc.balanceDue + g.balanceDue,
            invoiceCount: acc.invoiceCount + g.invoices.length,
        }),
        {
            current: 0,
            d1_30: 0,
            d31_60: 0,
            d61_90: 0,
            d90_plus: 0,
            balanceDue: 0,
            invoiceCount: 0,
        },
    );

    const offset = (page - 1) * pageSize;

    return {
        asOfDate: asOfIso,
        groups: groups.slice(offset, offset + pageSize),
        page,
        pageSize,
        totalCount: groups.length,
        totalPages: Math.max(1, Math.ceil(groups.length / pageSize)),
        totals: {
            ...totals,
            pastDue:
                totals.d1_30 + totals.d31_60 + totals.d61_90 + totals.d90_plus,
            customerCount: groups.length,
            mtd: Number(salesRow?.mtd ?? 0),
            ytd: Number(salesRow?.ytd ?? 0),
            l12m: Number(salesRow?.l12m ?? 0),
            l12mInvoiceCount: Number(salesRow?.invoiceCount ?? 0),
        },
    };
}

export type SalespersonAgingDetail = Awaited<
    ReturnType<typeof getSalespersonAgingDetail>
>;
export type SalespersonAgingGroup = SalespersonAgingDetail['groups'][number];

// -----------------------------------------------------------------------------
// Payment Receipts — money received, by date, like the old Cash Receipts
// Register.
// -----------------------------------------------------------------------------

export type PaymentReceiptsFilters = {
    startDate?: string;
    endDate?: string;
    page?: number;
    /** Days per page. */
    pageSize?: number;
};

/** Days (not payments) per page — a day's receipts never split; a month
 * fits on one page. */
const PAYMENT_RECEIPTS_PAGE_SIZE = 31;

/**
 * One payment from a customer as it was received (say, a check): one
 * payment row per invoice it paid, all with the same date, customer, method
 * and reference. Without a reference, the rows saved together (same
 * created_at, one transaction) are the receipt.
 */
export type PaymentReceipt = {
    customerNumber: string;
    customerName: string;
    paymentMethod: PaymentMethod | null;
    paymentRef: string | null;
    lines: { invoiceNumber: string; invoiceAmount: number; amount: number }[];
    total: number;
};

/** Money received per payment method; `unrecorded` is for payments from
 * before the method was recorded. */
export type PaymentMethodTotals = Record<PaymentMethod | 'unrecorded', number>;

/** Money received: in all, and per payment method. */
type AmountReceived = { total: number; byMethod: PaymentMethodTotals };

export type PaymentReceiptDay = AmountReceived & {
    date: string;
    receipts: PaymentReceipt[];
};

function nothingReceived(): AmountReceived {
    return {
        total: 0,
        byMethod: {
            cash: 0,
            check: 0,
            credit_card: 0,
            wire: 0,
            other: 0,
            unrecorded: 0,
        },
    };
}

function addReceived(
    to: AmountReceived,
    method: PaymentMethod | null,
    amount: number,
) {
    const key = method ?? 'unrecorded';
    to.total = roundCents(to.total + amount);
    to.byMethod[key] = roundCents(to.byMethod[key] + amount);
}

/** Payments received in the period (month to date unless dates are picked),
 * by date, then receipt, oldest first. */
export async function getPaymentReceipts(filters: PaymentReceiptsFilters) {
    const { startDate, endDate } = periodOrMonthToDate(filters);
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = filters.pageSize ?? PAYMENT_RECEIPTS_PAGE_SIZE;

    const rows = await db
        .select({
            paymentDate: payments.paymentDate,
            customerNumber: invoices.customerNumber,
            customerName: customers.customerName,
            paymentMethod: payments.paymentMethod,
            paymentRef: payments.paymentRef,
            invoiceNumber: payments.invoiceNumber,
            invoiceAmount: invoices.totalAmount,
            amount: payments.amount,
            savedAt: payments.createdAt,
        })
        .from(payments)
        .innerJoin(invoices, eq(invoices.invoiceNumber, payments.invoiceNumber))
        .innerJoin(
            customers,
            eq(customers.customerNumber, invoices.customerNumber),
        )
        .where(
            and(
                gte(payments.paymentDate, startDate),
                lte(payments.paymentDate, endDate),
                // Credit moving between invoices: no money received.
                isNull(payments.appliedToInvoiceNumber),
                isNull(payments.creditFromInvoiceNumber),
            ),
        )
        .orderBy(asc(payments.paymentDate), asc(payments.id));

    const days = new Map<string, PaymentReceiptDay>();
    const receipts = new Map<string, PaymentReceipt>();
    const totals = { ...nothingReceived(), receiptCount: 0 };
    for (const row of rows) {
        let day = days.get(row.paymentDate);
        if (!day) {
            day = { date: row.paymentDate, receipts: [], ...nothingReceived() };
            days.set(row.paymentDate, day);
        }
        const key = JSON.stringify([
            row.paymentDate,
            row.customerNumber,
            row.paymentMethod,
            // Imported payments were each saved on their own, so the
            // reference (the old system's receipt number) is what ties them.
            row.paymentRef ?? row.savedAt.toISOString(),
        ]);
        let receipt = receipts.get(key);
        if (!receipt) {
            receipt = {
                customerNumber: row.customerNumber,
                customerName: row.customerName,
                paymentMethod: row.paymentMethod,
                paymentRef: row.paymentRef,
                lines: [],
                total: 0,
            };
            receipts.set(key, receipt);
            day.receipts.push(receipt);
            totals.receiptCount += 1;
        }
        const amount = Number(row.amount);
        receipt.lines.push({
            invoiceNumber: row.invoiceNumber,
            invoiceAmount: Number(row.invoiceAmount),
            amount,
        });
        receipt.total = roundCents(receipt.total + amount);
        addReceived(day, row.paymentMethod, amount);
        addReceived(totals, row.paymentMethod, amount);
    }

    const offset = (page - 1) * pageSize;
    return {
        periodRange: { startDate, endDate },
        days: [...days.values()].slice(offset, offset + pageSize),
        totals,
        page,
        pageSize,
        totalCount: days.size,
        totalPages: Math.max(1, Math.ceil(days.size / pageSize)),
    };
}

// -----------------------------------------------------------------------------
// Commission — one salesperson's invoices over a period, for working out
// commission.
// -----------------------------------------------------------------------------

export type CommissionReportFilters = {
    salesperson: string;
    dateBy: CommissionDateBy;
    startDate?: string;
    endDate?: string;
    page?: number;
    pageSize?: number;
};

const COMMISSION_PAGE_SIZE = 100;

/** A salesperson's invoices in the period (month to date unless dates are
 * picked), with what they sold, shipped and cost; not voided ones. */
export async function getCommissionReport(filters: CommissionReportFilters) {
    const { startDate, endDate } = periodOrMonthToDate(filters);
    const page = Math.max(1, filters.page ?? 1);
    const pageSize = filters.pageSize ?? COMMISSION_PAGE_SIZE;
    // By paid date: invoices paid in full in the period (commission is paid
    // once the customer has paid).
    const byPaid = filters.dateBy === 'paid';
    const periodDate = byPaid ? invoices.paidDate : invoices.invoiceDate;
    const where = and(
        eq(invoices.salespersonCode, filters.salesperson),
        byPaid
            ? eq(invoices.invoiceStatus, 'paid')
            : ne(invoices.invoiceStatus, 'voided'),
        gte(periodDate, startDate),
        lte(periodDate, endDate),
    );

    const [rows, [totalsRow]] = await Promise.all([
        db
            .select({
                invoiceNumber: invoices.invoiceNumber,
                customerNumber: invoices.customerNumber,
                customerName: customers.customerName,
                invoiceDate: invoices.invoiceDate,
                totalAmount: invoices.totalAmount,
                freightAmount: invoices.freightAmount,
                costAmount: invoices.costAmount,
                invoiceStatus: invoices.invoiceStatus,
                balanceDue: invoices.balanceDue,
                paidDate: invoices.paidDate,
            })
            .from(invoices)
            .innerJoin(
                customers,
                eq(customers.customerNumber, invoices.customerNumber),
            )
            .where(where)
            .orderBy(asc(periodDate), asc(invoices.invoiceNumber))
            .limit(pageSize)
            .offset((page - 1) * pageSize),
        db
            .select({
                invoiceCount: count(),
                salesAmount: sql<string>`coalesce(sum(${invoices.totalAmount}), 0)`,
                shippingAmount: sql<string>`coalesce(sum(${invoices.freightAmount}), 0)`,
                costAmount: sql<string>`coalesce(sum(${invoices.costAmount}), 0)`,
            })
            .from(invoices)
            .where(where),
    ]);

    const invoiceCount = Number(totalsRow?.invoiceCount ?? 0);
    return {
        periodRange: { startDate, endDate },
        rows: rows.map((r) => ({
            invoiceNumber: r.invoiceNumber,
            customerNumber: r.customerNumber,
            customerName: r.customerName,
            invoiceDate: r.invoiceDate,
            // The invoice total, shipping included: what the old system
            // reported as the sales amount.
            salesAmount: Number(r.totalAmount),
            shippingAmount: Number(r.freightAmount),
            costAmount: Number(r.costAmount),
            invoiceStatus: r.invoiceStatus,
            balanceDue: Number(r.balanceDue),
            paidDate: r.paidDate,
        })),
        totals: {
            invoiceCount,
            salesAmount: Number(totalsRow?.salesAmount ?? 0),
            shippingAmount: Number(totalsRow?.shippingAmount ?? 0),
            costAmount: Number(totalsRow?.costAmount ?? 0),
        },
        page,
        pageSize,
        totalCount: invoiceCount,
        totalPages: Math.max(1, Math.ceil(invoiceCount / pageSize)),
    };
}

export type CommissionReport = Awaited<ReturnType<typeof getCommissionReport>>;
