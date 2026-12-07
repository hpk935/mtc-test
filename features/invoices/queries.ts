import {
    ilike,
    or,
    and,
    count,
    desc,
    eq,
    asc,
    gt,
    inArray,
    ne,
    isNull,
} from 'drizzle-orm';
import db from '@/lib/db';
import { invoices, invoiceItems, payments } from './schema';
import { creditAppliedSql } from './credit';
import { customers } from '@/features/customers/schema';
import { orders } from '@/features/orders/schema';
import { products } from '@/features/products/schema';
import { users } from '@/features/users/schema';
import { terms } from '@/features/reference-codes/schema';
import type { InvoiceStatus } from './constants';

const PAGE_SIZE_DEFAULT = 20;

export async function getInvoices({
    search,
    status,
    page = 1,
    pageSize = PAGE_SIZE_DEFAULT,
}: {
    search?: string;
    status?: InvoiceStatus;
    page?: number;
    pageSize?: number;
} = {}) {
    const offset = (page - 1) * pageSize;

    const conditions = [];

    if (status) {
        conditions.push(eq(invoices.invoiceStatus, status));
    }

    if (search) {
        conditions.push(
            or(
                ilike(invoices.invoiceNumber, `%${search}%`),
                ilike(invoices.orderNumber, `%${search}%`),
                ilike(customers.customerName, `%${search}%`),
                ilike(invoices.customerPoReference, `%${search}%`),
            )!,
        );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [data, [{ total }]] = await Promise.all([
        db
            .select({
                invoiceNumber: invoices.invoiceNumber,
                orderNumber: invoices.orderNumber,
                customerNumber: invoices.customerNumber,
                customerName: customers.customerName,
                invoiceDate: invoices.invoiceDate,
                totalAmount: invoices.totalAmount,
                balanceDue: invoices.balanceDue,
                invoiceStatus: invoices.invoiceStatus,
            })
            .from(invoices)
            .leftJoin(
                customers,
                eq(invoices.customerNumber, customers.customerNumber),
            )
            .where(whereClause)
            .orderBy(desc(invoices.invoiceDate))
            .limit(pageSize)
            .offset(offset),
        db
            .select({ total: count() })
            .from(invoices)
            .leftJoin(
                customers,
                eq(invoices.customerNumber, customers.customerNumber),
            )
            .where(whereClause),
    ]);

    return {
        invoices: data,
        totalCount: total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
    };
}

export type InvoiceListItem = Awaited<
    ReturnType<typeof getInvoices>
>['invoices'][number];

export async function getInvoicesByCustomer(
    customerNumber: string,
    { page = 1, pageSize = 10 }: { page?: number; pageSize?: number } = {},
) {
    const offset = (page - 1) * pageSize;
    const where = eq(invoices.customerNumber, customerNumber);

    const [data, [{ total }]] = await Promise.all([
        db
            .select({
                invoiceNumber: invoices.invoiceNumber,
                invoiceDate: invoices.invoiceDate,
                totalAmount: invoices.totalAmount,
                balanceDue: invoices.balanceDue,
                invoiceStatus: invoices.invoiceStatus,
            })
            .from(invoices)
            .where(where)
            .orderBy(desc(invoices.invoiceDate))
            .limit(pageSize)
            .offset(offset),
        db.select({ total: count() }).from(invoices).where(where),
    ]);

    return {
        invoices: data,
        totalCount: total,
        totalPages: Math.ceil(total / pageSize),
    };
}

export type CustomerInvoiceItem = Awaited<
    ReturnType<typeof getInvoicesByCustomer>
>['invoices'][number];

/**
 * Every invoice a customer still owes on, oldest first: the order a payment
 * spread across them is applied in.
 */
export async function getOpenInvoicesByCustomer(customerNumber: string) {
    return db
        .select({
            invoiceNumber: invoices.invoiceNumber,
            invoiceDate: invoices.invoiceDate,
            balanceDue: invoices.balanceDue,
        })
        .from(invoices)
        .where(
            and(
                eq(invoices.customerNumber, customerNumber),
                inArray(invoices.invoiceStatus, ['open', 'partially_paid']),
                gt(invoices.balanceDue, '0'),
            ),
        )
        .orderBy(asc(invoices.invoiceDate), asc(invoices.invoiceNumber));
}

export type OpenInvoiceItem = Awaited<
    ReturnType<typeof getOpenInvoicesByCustomer>
>[number];

export async function findInvoiceByNumber(invoiceNumber: string) {
    const [invoice] = await db
        .select({
            invoiceNumber: invoices.invoiceNumber,
            orderNumber: invoices.orderNumber,
            customerNumber: invoices.customerNumber,
            customerName: customers.customerName,
            salespersonCode: invoices.salespersonCode,
            salespersonFirstName: users.firstName,
            salespersonLastName: users.lastName,
            invoiceDate: invoices.invoiceDate,
            customerPoReference: invoices.customerPoReference,
            freightTerm: invoices.freightTerm,
            shipToName: invoices.shipToName,
            shipToAddress1: invoices.shipToAddress1,
            shipToAddress2: invoices.shipToAddress2,
            shipToCity: invoices.shipToCity,
            shipToStateCode: invoices.shipToStateCode,
            shipToPostalCode: invoices.shipToPostalCode,
            termCode: invoices.termCode,
            territoryCode: invoices.territoryCode,
            salesTaxAmount: invoices.salesTaxAmount,
            subtotalAmount: invoices.subtotalAmount,
            freightAmount: invoices.freightAmount,
            creditAmount: invoices.creditAmount,
            totalAmount: invoices.totalAmount,
            costAmount: invoices.costAmount,
            invoiceStatus: invoices.invoiceStatus,
            dueDate: invoices.dueDate,
            amountPaid: invoices.amountPaid,
            // Part of amountPaid: customer credit applied to this invoice.
            creditApplied: creditAppliedSql,
            balanceDue: invoices.balanceDue,
            paidDate: invoices.paidDate,
            paymentRef: invoices.paymentRef,
            shippingNote: invoices.shippingNote,
            trackingNumber: orders.trackingNumber,
            createdAt: invoices.createdAt,
        })
        .from(invoices)
        .leftJoin(
            customers,
            eq(invoices.customerNumber, customers.customerNumber),
        )
        .leftJoin(users, eq(invoices.salespersonCode, users.employeeId))
        .leftJoin(orders, eq(invoices.orderNumber, orders.orderNumber))
        .where(eq(invoices.invoiceNumber, invoiceNumber))
        .limit(1);
    return invoice ?? null;
}

export type InvoiceDetail = NonNullable<
    Awaited<ReturnType<typeof findInvoiceByNumber>>
>;

const ITEMS_PAGE_SIZE = 20;

export async function getInvoiceItems({
    invoiceNumber,
    page = 1,
    pageSize = ITEMS_PAGE_SIZE,
}: {
    invoiceNumber: string;
    page?: number;
    pageSize?: number;
}) {
    const offset = (page - 1) * pageSize;
    const where = eq(invoiceItems.invoiceNumber, invoiceNumber);

    const [data, [{ total }]] = await Promise.all([
        db
            .select({
                id: invoiceItems.id,
                itemNumber: invoiceItems.itemNumber,
                description: products.description,
                unitPrice: invoiceItems.unitPrice,
                qtyOrdered: invoiceItems.qtyOrdered,
                qtyShipped: invoiceItems.qtyShipped,
                discount: invoiceItems.discount,
                lineTotal: invoiceItems.lineTotal,
                caseWeight: products.caseWeight,
                maxQty: products.maxQty,
            })
            .from(invoiceItems)
            .leftJoin(
                products,
                eq(invoiceItems.itemNumber, products.itemNumber),
            )
            .where(where)
            .orderBy(asc(invoiceItems.itemNumber))
            .limit(pageSize)
            .offset(offset),
        db.select({ total: count() }).from(invoiceItems).where(where),
    ]);

    return {
        items: data,
        totalCount: total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
    };
}

export type InvoiceItemDetail = Awaited<
    ReturnType<typeof getInvoiceItems>
>['items'][number];

export async function getPaymentsByInvoice(invoiceNumber: string) {
    return db
        .select({
            id: payments.id,
            amount: payments.amount,
            paymentDate: payments.paymentDate,
            paymentMethod: payments.paymentMethod,
            paymentRef: payments.paymentRef,
            createdAt: payments.createdAt,
        })
        .from(payments)
        .where(eq(payments.invoiceNumber, invoiceNumber))
        .orderBy(desc(payments.paymentDate), desc(payments.id));
}

export type PaymentRecord = Awaited<
    ReturnType<typeof getPaymentsByInvoice>
>[number];

/** Money a customer has paid on their invoices, newest first. */
export async function getPaymentsByCustomer(
    customerNumber: string,
    { page = 1, pageSize = 10 }: { page?: number; pageSize?: number } = {},
) {
    const offset = (page - 1) * pageSize;
    const where = and(
        eq(invoices.customerNumber, customerNumber),
        // Money received only: leave out both sides of credit moved between
        // the customer's invoices.
        isNull(payments.appliedToInvoiceNumber),
        isNull(payments.creditFromInvoiceNumber),
    );

    const [data, [{ total }]] = await Promise.all([
        db
            .select({
                id: payments.id,
                invoiceNumber: payments.invoiceNumber,
                amount: payments.amount,
                paymentDate: payments.paymentDate,
                paymentMethod: payments.paymentMethod,
                paymentRef: payments.paymentRef,
            })
            .from(payments)
            .innerJoin(
                invoices,
                eq(payments.invoiceNumber, invoices.invoiceNumber),
            )
            .where(where)
            .orderBy(desc(payments.paymentDate), desc(payments.id))
            .limit(pageSize)
            .offset(offset),
        db
            .select({ total: count() })
            .from(payments)
            .innerJoin(
                invoices,
                eq(payments.invoiceNumber, invoices.invoiceNumber),
            )
            .where(where),
    ]);

    return {
        payments: data,
        totalCount: total,
        totalPages: Math.ceil(total / pageSize),
    };
}

export type CustomerPaymentItem = Awaited<
    ReturnType<typeof getPaymentsByCustomer>
>['payments'][number];

// --- Print ---

/** Everything the printed invoice needs: header, bill-to, and every line. */
export async function getInvoicePrintData(invoiceNumber: string) {
    const [invoice] = await db
        .select({
            invoiceNumber: invoices.invoiceNumber,
            invoiceDate: invoices.invoiceDate,
            invoiceStatus: invoices.invoiceStatus,
            orderNumber: invoices.orderNumber,
            orderDate: orders.orderDate,
            customerNumber: invoices.customerNumber,
            customerName: customers.customerName,
            billingAddress1: customers.billingAddress1,
            billingAddress2: customers.billingAddress2,
            billingCity: customers.billingCity,
            billingStateCode: customers.billingStateCode,
            billingPostalCode: customers.billingPostalCode,
            mainPhone: customers.mainPhone,
            salespersonCode: invoices.salespersonCode,
            salespersonFirstName: users.firstName,
            salespersonLastName: users.lastName,
            customerPoReference: invoices.customerPoReference,
            freightTerm: invoices.freightTerm,
            termCode: invoices.termCode,
            termDescription: terms.description,
            shipToName: invoices.shipToName,
            shipToAddress1: invoices.shipToAddress1,
            shipToAddress2: invoices.shipToAddress2,
            shipToCity: invoices.shipToCity,
            shipToStateCode: invoices.shipToStateCode,
            shipToPostalCode: invoices.shipToPostalCode,
            shippingNote: invoices.shippingNote,
            trackingNumber: orders.trackingNumber,
            subtotalAmount: invoices.subtotalAmount,
            salesTaxAmount: invoices.salesTaxAmount,
            freightAmount: invoices.freightAmount,
            creditAmount: invoices.creditAmount,
            totalAmount: invoices.totalAmount,
            amountPaid: invoices.amountPaid,
            creditApplied: creditAppliedSql,
            balanceDue: invoices.balanceDue,
            dueDate: invoices.dueDate,
        })
        .from(invoices)
        .leftJoin(
            customers,
            eq(invoices.customerNumber, customers.customerNumber),
        )
        .leftJoin(users, eq(invoices.salespersonCode, users.employeeId))
        .leftJoin(orders, eq(invoices.orderNumber, orders.orderNumber))
        .leftJoin(terms, eq(invoices.termCode, terms.code))
        .where(eq(invoices.invoiceNumber, invoiceNumber))
        .limit(1);

    if (!invoice) return null;

    const items = await db
        .select({
            id: invoiceItems.id,
            itemNumber: invoiceItems.itemNumber,
            description: products.description,
            upcNumber: products.upcNumber,
            unitSoldBy: products.unitSoldBy,
            minQty: products.minQty,
            maxQty: products.maxQty,
            qtyOrdered: invoiceItems.qtyOrdered,
            qtyShipped: invoiceItems.qtyShipped,
            unitPrice: invoiceItems.unitPrice,
            discount: invoiceItems.discount,
            lineTotal: invoiceItems.lineTotal,
        })
        .from(invoiceItems)
        .leftJoin(products, eq(invoiceItems.itemNumber, products.itemNumber))
        .where(
            and(
                eq(invoiceItems.invoiceNumber, invoiceNumber),
                // Legacy data carries empty placeholder rows (nothing
                // ordered, shipped, or billed); they don't belong on paper.
                or(
                    ne(invoiceItems.qtyOrdered, 0),
                    ne(invoiceItems.qtyShipped, 0),
                    ne(invoiceItems.lineTotal, '0'),
                ),
            ),
        )
        .orderBy(asc(invoiceItems.itemNumber), asc(invoiceItems.id));

    return { invoice, items };
}

export type InvoicePrintData = NonNullable<
    Awaited<ReturnType<typeof getInvoicePrintData>>
>;
