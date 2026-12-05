/**
 * What the order form holds: the values it starts from, their shape (so a
 * draft kept in the browser can be checked before it's restored), and which
 * edits count as unsaved changes.
 */
import { z } from 'zod';

export const customerInfoSchema = z.object({
    customerNumber: z.string(),
    customerName: z.string(),
    termCode: z.string(),
    salespersonCode: z.string(),
    defaultFreightTerm: z.string(),
});
export type CustomerInfo = z.infer<typeof customerInfoSchema>;

export const shipToAddressSchema = z.object({
    shipToId: z.string(),
    locationName: z.string(),
    address1: z.string(),
    address2: z.string().nullable(),
    city: z.string(),
    stateCode: z.string(),
    postalCode: z.string(),
    isFavorite: z.boolean(),
});
export type ShipToAddress = z.infer<typeof shipToAddressSchema>;

export const lineItemSchema = z.object({
    key: z.string(),
    itemNumber: z.string(),
    description: z.string(),
    qtyOrdered: z.number(),
    unitPrice: z.number(),
    discount: z.number(),
    qtyAvailable: z.number().nullable(),
    innerCasePrice: z.number().nullable(),
    unitWeight: z.number().nullable(),
});
export type LineItem = z.infer<typeof lineItemSchema>;

export const orderFormValuesSchema = z.object({
    customer: customerInfoSchema.nullable(),
    shipToId: z.string(),
    /** The chosen address, once known (Edit loads it after opening). */
    shipTo: shipToAddressSchema.nullable(),
    salespersonCode: z.string(),
    orderDate: z.string(),
    customerPoReference: z.string(),
    freightTerm: z.string(),
    termCode: z.string(),
    freightAmount: z.string(),
    salesTaxAmount: z.string(),
    shippingNote: z.string(),
    lineItems: z.array(lineItemSchema).min(1),
});
export type OrderFormValues = z.infer<typeof orderFormValuesSchema>;

/** A saved order, as the Edit page passes it to the form. */
export interface OrderFormInitialData {
    customerNumber: string;
    customerName: string;
    salespersonCode: string;
    orderDate: string;
    customerPoReference: string | null;
    freightTerm: string;
    shipToId: string;
    termCode: string;
    freightAmount: string;
    salesTaxAmount: string;
    shippingNote: string | null;
    lineItems: {
        itemNumber: string;
        description: string | null;
        qtyOrdered: number;
        unitPrice: string;
        discount: string;
        caseWeight: string | null;
        maxQty: number | null;
        /** The product's stock available: in stock less every open order's
         *  quantity, this order's included. */
        qtyAvailable: number | null;
        /** The product's inner-case price now, for reference. */
        innerCasePrice: string | null;
    }[];
}

/**
 * How many of each item a saved order holds. An open order's stock is
 * reserved already, and saving an edit frees it before reserving the new
 * quantities, so it counts toward the stock the order can have.
 */
export function stockHeldBySavedOrder(
    initialData: OrderFormInitialData | undefined,
): Map<string, number> {
    const held = new Map<string, number>();
    for (const li of initialData?.lineItems ?? []) {
        held.set(li.itemNumber, (held.get(li.itemNumber) ?? 0) + li.qtyOrdered);
    }
    return held;
}

function generateKey(): string {
    return Math.random().toString(36).slice(2, 10);
}

export function emptyLineItem(): LineItem {
    return {
        key: generateKey(),
        itemNumber: '',
        description: '',
        qtyOrdered: 1,
        unitPrice: 0,
        discount: 0,
        qtyAvailable: null,
        innerCasePrice: null,
        unitWeight: null,
    };
}

/** The form's values for a saved order, or for a new one when there's none. */
export function initialOrderFormValues(
    initialData: OrderFormInitialData | undefined,
    today: string,
): OrderFormValues {
    if (!initialData) {
        return {
            customer: null,
            shipToId: '',
            shipTo: null,
            salespersonCode: '',
            orderDate: today,
            customerPoReference: '',
            freightTerm: '',
            termCode: '',
            freightAmount: '',
            salesTaxAmount: '',
            shippingNote: '',
            lineItems: [emptyLineItem()],
        };
    }

    const held = stockHeldBySavedOrder(initialData);

    return {
        customer: {
            customerNumber: initialData.customerNumber,
            customerName: initialData.customerName,
            termCode: initialData.termCode,
            salespersonCode: initialData.salespersonCode,
            defaultFreightTerm: initialData.freightTerm,
        },
        shipToId: initialData.shipToId,
        shipTo: null,
        salespersonCode: initialData.salespersonCode,
        orderDate: initialData.orderDate,
        customerPoReference: initialData.customerPoReference ?? '',
        freightTerm: initialData.freightTerm,
        termCode: initialData.termCode,
        freightAmount: initialData.freightAmount,
        salesTaxAmount: initialData.salesTaxAmount,
        shippingNote: initialData.shippingNote ?? '',
        lineItems: initialData.lineItems.length
            ? initialData.lineItems.map((li) => ({
                  key: generateKey(),
                  itemNumber: li.itemNumber,
                  description: li.description ?? '',
                  qtyOrdered: li.qtyOrdered,
                  unitPrice: Number(li.unitPrice),
                  discount: Number(li.discount),
                  qtyAvailable:
                      li.qtyAvailable === null
                          ? null
                          : li.qtyAvailable + (held.get(li.itemNumber) ?? 0),
                  innerCasePrice:
                      li.innerCasePrice === null
                          ? null
                          : Number(li.innerCasePrice),
                  unitWeight:
                      li.caseWeight != null && li.maxQty
                          ? Number(li.caseWeight) / li.maxQty
                          : null,
              }))
            : [emptyLineItem()],
    };
}

// Saving drops a line with no product and no amount, so it isn't a change.
function isBlankLine(li: LineItem): boolean {
    return (
        li.itemNumber.trim() === '' && li.unitPrice === 0 && li.discount === 0
    );
}

function amount(value: string): number {
    return Number(value) || 0;
}

/**
 * What saving the form would store, as a string: equal snapshots mean there's
 * nothing to save. Leaves out what's only shown for reference (stock
 * available, weights, descriptions) and the lines' internal keys, so the same
 * saved order always gives the same snapshot.
 */
export function orderFormSnapshot(values: OrderFormValues): string {
    return JSON.stringify([
        values.customer?.customerNumber ?? '',
        values.shipToId,
        values.salespersonCode,
        values.orderDate,
        values.customerPoReference,
        values.freightTerm,
        values.termCode,
        amount(values.freightAmount),
        amount(values.salesTaxAmount),
        values.shippingNote,
        values.lineItems
            .filter((li) => !isBlankLine(li))
            .map((li) => [
                li.itemNumber,
                li.qtyOrdered,
                li.unitPrice,
                li.discount,
            ]),
    ]);
}

/** Whether the form holds edits that saving would store. */
export function orderFormHasChanges(
    values: OrderFormValues,
    baseline: OrderFormValues,
): boolean {
    return orderFormSnapshot(values) !== orderFormSnapshot(baseline);
}

/**
 * What the browser keeps of the form as a draft. An order date left at its
 * default isn't kept: a new order started yesterday should reopen dated
 * today, not yesterday.
 */
export function orderFormDraft(
    values: OrderFormValues,
    baseline: OrderFormValues,
): OrderFormValues {
    return values.orderDate === baseline.orderDate
        ? { ...values, orderDate: '' }
        : values;
}

/**
 * The form's values from a draft kept by `orderFormDraft`. The stock
 * available a draft noted may be long out of date: a line takes it from the
 * baseline (a saved order, just loaded) when that has the item, and shows it
 * as unknown otherwise.
 */
export function orderFormFromDraft(
    draft: OrderFormValues,
    baseline: OrderFormValues,
): OrderFormValues {
    const fresh = new Map(
        baseline.lineItems
            .filter((li) => li.itemNumber !== '')
            .map((li) => [li.itemNumber, li.qtyAvailable]),
    );
    const restored = {
        ...draft,
        lineItems: draft.lineItems.map((li) => ({
            ...li,
            qtyAvailable: fresh.get(li.itemNumber) ?? null,
        })),
    };
    return draft.orderDate === ''
        ? { ...restored, orderDate: baseline.orderDate }
        : restored;
}
