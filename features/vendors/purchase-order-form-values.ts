/**
 * What the purchase order form holds: the values it starts from, their shape
 * (so a draft kept in the browser can be checked before it's restored), and
 * which edits count as unsaved changes.
 */
import { z } from 'zod';

export const purchaseOrderLineSchema = z.object({
    key: z.string(),
    // null while the row's product box is empty or being retyped.
    productId: z.number().nullable(),
    itemNumber: z.string(),
    description: z.string(),
    qtyOrdered: z.number(),
    unitCost: z.string(),
    // Drafts kept before lines could be marked new restore as not new.
    isNew: z.boolean().default(false),
    // The product's Landed Cost, shown beside the line as a costing
    // reference; not saved on the PO. '' until a product is picked, and in
    // drafts kept before lines showed it.
    landedCost: z.string().default(''),
});
export type PurchaseOrderLine = z.infer<typeof purchaseOrderLineSchema>;

export const purchaseOrderFormValuesSchema = z.object({
    vendorId: z.string(),
    orderDate: z.string(),
    expectedDate: z.string(),
    freightAmount: z.string(),
    notes: z.string(),
    vessel: z.string(),
    departedDate: z.string(),
    vendorInvoiceNumber: z.string(),
    lines: z.array(purchaseOrderLineSchema).min(1),
});
export type PurchaseOrderFormValues = z.infer<
    typeof purchaseOrderFormValuesSchema
>;

/** A saved draft purchase order, as the Edit page passes it to the form. */
export type ExistingPurchaseOrder = {
    id: number;
    vendorId: number;
    orderDate: string;
    expectedDate: string | null;
    freightAmount: string;
    notes: string | null;
    vessel: string | null;
    departedDate: string | null;
    vendorInvoiceNumber: string | null;
    items: {
        productId: number;
        itemNumber: string;
        description: string;
        qtyOrdered: number;
        unitCost: string;
        isNew: boolean;
        landedCost: string;
    }[];
};

export function emptyPurchaseOrderLine(): PurchaseOrderLine {
    return {
        key: Math.random().toString(36).slice(2, 10),
        productId: null,
        itemNumber: '',
        description: '',
        qtyOrdered: 0,
        unitCost: '',
        isNew: false,
        landedCost: '',
    };
}

/**
 * The form's values for a saved purchase order, or for a new one (for
 * `defaultVendorId` when opened from a vendor's page).
 */
export function initialPurchaseOrderFormValues(
    {
        purchaseOrder,
        defaultVendorId,
    }: { purchaseOrder?: ExistingPurchaseOrder; defaultVendorId?: number },
    today: string,
): PurchaseOrderFormValues {
    const vendorId = purchaseOrder?.vendorId ?? defaultVendorId;
    return {
        vendorId: vendorId ? String(vendorId) : '',
        orderDate: purchaseOrder?.orderDate ?? today,
        expectedDate: purchaseOrder?.expectedDate ?? '',
        freightAmount: purchaseOrder?.freightAmount ?? '',
        notes: purchaseOrder?.notes ?? '',
        vessel: purchaseOrder?.vessel ?? '',
        departedDate: purchaseOrder?.departedDate ?? '',
        vendorInvoiceNumber: purchaseOrder?.vendorInvoiceNumber ?? '',
        lines: purchaseOrder?.items.length
            ? purchaseOrder.items.map((i, idx) => ({
                  key: `existing-${idx}`,
                  productId: i.productId,
                  itemNumber: i.itemNumber,
                  description: i.description,
                  qtyOrdered: i.qtyOrdered,
                  unitCost: i.unitCost,
                  isNew: i.isNew,
                  landedCost: i.landedCost,
              }))
            : [emptyPurchaseOrderLine()],
    };
}

// Saving drops a line with no product, qty or cost, so it isn't a change.
function isBlankLine(l: PurchaseOrderLine): boolean {
    return l.productId === null && l.qtyOrdered === 0 && l.unitCost === '';
}

function amount(value: string): number {
    return Number(value) || 0;
}

/**
 * What saving the form would store, as a string: equal snapshots mean there's
 * nothing to save. Leaves out descriptions, landed costs and the lines'
 * internal keys, so the same saved purchase order always gives the same
 * snapshot.
 */
export function purchaseOrderFormSnapshot(
    values: PurchaseOrderFormValues,
): string {
    return JSON.stringify([
        values.vendorId,
        values.orderDate,
        values.expectedDate,
        amount(values.freightAmount),
        values.notes,
        values.vessel,
        values.departedDate,
        values.vendorInvoiceNumber,
        values.lines
            .filter((l) => !isBlankLine(l))
            .map((l) => [
                l.productId,
                l.qtyOrdered,
                amount(l.unitCost),
                l.isNew,
            ]),
    ]);
}

/** Whether the form holds edits that saving would store. */
export function purchaseOrderFormHasChanges(
    values: PurchaseOrderFormValues,
    baseline: PurchaseOrderFormValues,
): boolean {
    return (
        purchaseOrderFormSnapshot(values) !==
        purchaseOrderFormSnapshot(baseline)
    );
}

/**
 * What the browser keeps of the form as a draft. An order date left at its
 * default isn't kept: a new purchase order started yesterday should reopen dated
 * today, not yesterday.
 */
export function purchaseOrderFormDraft(
    values: PurchaseOrderFormValues,
    baseline: PurchaseOrderFormValues,
): PurchaseOrderFormValues {
    return values.orderDate === baseline.orderDate
        ? { ...values, orderDate: '' }
        : values;
}

/**
 * The form's values from a draft kept by `purchaseOrderFormDraft`. A line
 * for a product on the saved purchase order shows the landed cost the
 * product has now, not the one it had when the draft was kept.
 */
export function purchaseOrderFormFromDraft(
    draft: PurchaseOrderFormValues,
    baseline: PurchaseOrderFormValues,
): PurchaseOrderFormValues {
    const costNow = new Map(
        baseline.lines.map((l) => [l.productId, l.landedCost]),
    );
    const lines = draft.lines.map((l) =>
        l.productId !== null && costNow.has(l.productId)
            ? { ...l, landedCost: costNow.get(l.productId)! }
            : l,
    );
    return {
        ...draft,
        orderDate:
            draft.orderDate === '' ? baseline.orderDate : draft.orderDate,
        lines,
    };
}
