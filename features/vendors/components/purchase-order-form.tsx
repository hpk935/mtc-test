'use client';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { todayIso } from '@/lib/dates';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/money-input';
import { parseMoney } from '@/lib/money';
import { Label } from '@/components/ui/label';
import { DatePicker } from '@/components/ui/date-picker';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { formatCurrency, formatDate } from '@/lib/utils';
import { createPurchaseOrder, updatePurchaseOrderDraft } from '../actions';
import type { LastUnitCost } from '../queries';
import type { ActionResult } from '@/types';
import { navigationProgress } from '@/lib/navigation-progress';
import { LineItemsScrollArea } from '@/components/line-items-scroll-area';
import {
  DraftRestoredNotice,
  FormActionBar,
  LeavePageDialog,
} from '@/components/unsaved-changes';
import {
  useFormDraft,
  useUnsavedChanges,
  type FormDraft,
} from '@/hooks/use-form-draft';
import {
  ignoreKeyboardClick,
  moveToNextFieldOnEnter,
  preventEnterSubmit,
} from '@/lib/enter-key';
import {
  ProductSearchInput,
  type ProductSearchResult,
} from '@/features/products/components/product-search-input';
import {
  emptyPurchaseOrderLine,
  initialPurchaseOrderFormValues,
  purchaseOrderFormDraft,
  purchaseOrderFormFromDraft,
  purchaseOrderFormHasChanges,
  purchaseOrderFormSnapshot,
  purchaseOrderFormValuesSchema,
  type ExistingPurchaseOrder,
  type PurchaseOrderFormValues,
  type PurchaseOrderLine,
} from '../purchase-order-form-values';

type VendorOption = { id: number; vendorCode: string; name: string };

function OptionalTag() {
  return (
    <span className="text-muted-foreground ml-1 text-xs font-normal">
      (optional)
    </span>
  );
}

// Item # | New | Description | Landed Cost | Qty | Unit Cost | Line Total
// | remove
const LINE_GRID =
  'grid grid-cols-[minmax(120px,1fr)_40px_minmax(160px,2fr)_96px_88px_104px_104px_36px] gap-3';

type Line = PurchaseOrderLine;

type PickedLine = Line & { productId: number };

// Last unit cost per product from one vendor. null = never ordered from the
// vendor; a missing key = not looked up yet.
interface LastCosts {
  vendorId: string | null;
  byProduct: Record<number, LastUnitCost | null>;
}

type PurchaseOrderFormProps = {
  vendors: VendorOption[];
  purchaseOrder?: ExistingPurchaseOrder;
  defaultVendorId?: number;
  mode?: 'create' | 'edit';
};

export function PurchaseOrderForm(props: PurchaseOrderFormProps) {
  const { purchaseOrder, defaultVendorId, mode = 'create' } = props;
  const editing = mode === 'edit' && purchaseOrder ? purchaseOrder : null;

  // The form's values with nothing changed: the saved PO, or a new one.
  const baseline = useMemo(
    () =>
      initialPurchaseOrderFormValues(
        { purchaseOrder, defaultVendorId },
        todayIso(),
      ),
    [purchaseOrder, defaultVendorId],
  );
  const draft = useFormDraft({
    key: editing ? `purchase-order:${editing.id}` : 'purchase-order:new',
    base: editing ? purchaseOrderFormSnapshot(baseline) : '',
    schema: purchaseOrderFormValuesSchema,
  });

  return (
    <PurchaseOrderFormFields
      // Restoring or discarding a draft starts the form over from its values.
      key={draft.restored ? 'draft' : 'saved'}
      {...props}
      baseline={baseline}
      draft={draft}
    />
  );
}

function PurchaseOrderFormFields({
  vendors,
  purchaseOrder,
  mode = 'create',
  baseline,
  draft,
}: PurchaseOrderFormProps & {
  baseline: PurchaseOrderFormValues;
  draft: FormDraft<PurchaseOrderFormValues>;
}) {
  const isEdit = mode === 'edit';
  const initial = draft.restored
    ? purchaseOrderFormFromDraft(draft.restored.values, baseline)
    : baseline;

  const [vendorId, setVendorId] = useState(initial.vendorId);
  const [orderDate, setOrderDate] = useState(initial.orderDate);
  const [expectedDate, setExpectedDate] = useState(initial.expectedDate);
  const [freightAmount, setFreightAmount] = useState(initial.freightAmount);
  const [notes, setNotes] = useState(initial.notes);
  const [vessel, setVessel] = useState(initial.vessel);
  const [departedDate, setDepartedDate] = useState(initial.departedDate);
  const [vendorInvoiceNumber, setVendorInvoiceNumber] = useState(
    initial.vendorInvoiceNumber,
  );
  const [lines, setLines] = useState<Line[]>(initial.lines);
  const qtyRefs = useRef(new Map<string, HTMLInputElement>());

  const values = useMemo<PurchaseOrderFormValues>(
    () => ({
      vendorId,
      orderDate,
      expectedDate,
      freightAmount,
      notes,
      vessel,
      departedDate,
      vendorInvoiceNumber,
      lines,
    }),
    [
      vendorId,
      orderDate,
      expectedDate,
      freightAmount,
      notes,
      vessel,
      departedDate,
      vendorInvoiceNumber,
      lines,
    ],
  );
  const unsaved = purchaseOrderFormHasChanges(values, baseline);
  const draftValues = useMemo(
    () => purchaseOrderFormDraft(values, baseline),
    [values, baseline],
  );
  const { markSaved, discardDraft, leaveDialog, draftStatus } =
    useUnsavedChanges({ draft, values: draftValues, unsaved });

  const addLine = () => setLines((prev) => [...prev, emptyPurchaseOrderLine()]);

  // Keep at least one row to type the next product into.
  const removeLine = (key: string) =>
    setLines((prev) =>
      prev.length <= 1 ? prev : prev.filter((l) => l.key !== key),
    );

  const updateLine = (key: string, patch: Partial<Line>) =>
    setLines((prev) =>
      prev.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    );

  // A product goes on a purchase order once: picking one that's already on
  // another line jumps to that line's Qty instead.
  function pickProduct(key: string, p: ProductSearchResult) {
    const index = lines.findIndex(
      (l) => l.key !== key && l.productId === p.productId,
    );
    if (index !== -1) {
      toast.error(`${p.itemNumber} is already on line ${index + 1}.`);
      const otherKey = lines[index].key;
      setTimeout(() => qtyRefs.current.get(otherKey)?.focus(), 0);
      return false;
    }
    // Cost is per product, so a line switched to another product starts with
    // a blank cost rather than the old product's.
    updateLine(key, {
      productId: p.productId,
      itemNumber: p.itemNumber,
      description: p.description,
      unitCost: '',
      landedCost: p.landedCost,
    });
  }

  // --- Last unit cost (reference for costing each line) ---
  const selectedVendorId = vendorId || null;
  const selectedProductsKey = [
    ...new Set(
      lines.map((l) => l.productId).filter((id): id is number => id !== null),
    ),
  ]
    .sort((a, b) => a - b)
    .join(',');
  const [lastCosts, setLastCosts] = useState<LastCosts>({
    vendorId: null,
    byProduct: {},
  });

  useEffect(() => {
    if (!selectedVendorId || !selectedProductsKey) return;
    const known =
      lastCosts.vendorId === selectedVendorId ? lastCosts.byProduct : {};
    const missing = selectedProductsKey
      .split(',')
      .map(Number)
      .filter((productId) => !(productId in known));
    if (missing.length === 0) return;

    let cancelled = false;
    const params = new URLSearchParams();
    for (const productId of missing)
      params.append('products', String(productId));
    fetch(
      `/api/vendors/${encodeURIComponent(selectedVendorId)}/last-costs?${params}`,
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json?.data) return;
        const found = new Map(
          (json.data as LastUnitCost[]).map((r) => [r.productId, r]),
        );
        setLastCosts((prev) => {
          const byProduct =
            prev.vendorId === selectedVendorId ? { ...prev.byProduct } : {};
          for (const productId of missing) {
            byProduct[productId] = found.get(productId) ?? null;
          }
          return { vendorId: selectedVendorId, byProduct };
        });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedVendorId, selectedProductsKey, lastCosts]);

  function lastCostFor(productId: number | null) {
    if (productId === null || lastCosts.vendorId !== selectedVendorId) {
      return undefined;
    }
    return lastCosts.byProduct[productId];
  }

  const subtotal = lines.reduce(
    (s, l) => s + l.qtyOrdered * Number(l.unitCost || 0),
    0,
  );
  const total = subtotal + Number(freightAmount || 0);

  async function onSubmit(
    _: ActionResult<unknown> | null,
  ): Promise<ActionResult<unknown> | null> {
    if (!vendorId) {
      toast.error('Please select a vendor.');
      return null;
    }
    // Retyping a line's product box un-picks it but keeps its qty and cost.
    // Don't silently drop such a line.
    const unpickedIndex = lines.findIndex(
      (l) => l.productId === null && (l.qtyOrdered > 0 || l.unitCost !== ''),
    );
    if (unpickedIndex !== -1) {
      toast.error(
        `Line ${unpickedIndex + 1} has no product selected. Pick a product${lines.length > 1 ? ' or remove the line' : ''}.`,
      );
      return null;
    }
    const picked = lines.filter((l): l is PickedLine => l.productId !== null);
    if (picked.length === 0) {
      toast.error('Add at least one line item.');
      return null;
    }
    for (const l of picked) {
      if (l.qtyOrdered <= 0) {
        toast.error(`Qty must be > 0 for ${l.itemNumber}.`);
        return null;
      }
      const cost = Number(l.unitCost);
      if (!l.unitCost || Number.isNaN(cost) || cost <= 0) {
        toast.error(`Unit cost is required for ${l.itemNumber}.`);
        return null;
      }
    }

    const payload = {
      vendorId,
      orderDate,
      expectedDate: expectedDate || undefined,
      freightAmount,
      notes: notes || undefined,
      vessel,
      departedDate,
      vendorInvoiceNumber,
      items: picked.map((l) => ({
        productId: l.productId,
        qtyOrdered: l.qtyOrdered,
        unitCost: l.unitCost || '0',
        isNew: l.isNew,
      })),
    };

    const result =
      isEdit && purchaseOrder
        ? await updatePurchaseOrderDraft(purchaseOrder.id, payload)
        : await createPurchaseOrder(payload);

    if (result.success) {
      // Before navigating, so leaving doesn't warn about unsaved changes.
      markSaved();
      toast.success(
        isEdit ? 'Purchase order updated.' : 'Purchase order created.',
      );
      const id =
        isEdit && purchaseOrder
          ? purchaseOrder.id
          : (result as { data: { id: number } }).data.id;
      navigationProgress.start('page');
      window.location.href = `/purchase-orders/${id}`;
    } else {
      toast.error(result.error);
    }
    return result;
  }

  const [, formAction, pending] = useActionState<
    ActionResult<unknown> | null,
    FormData
  >((state) => onSubmit(state), null);

  return (
    <form
      action={formAction}
      onKeyDown={preventEnterSubmit}
      className="space-y-8">
      {draft.restored && unsaved && (
        <DraftRestoredNotice
          savedAt={draft.restored.savedAt}
          onDiscard={discardDraft}
        />
      )}
      <LeavePageDialog {...leaveDialog} />
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <Label>Vendor</Label>
          <VendorSearchPicker
            vendors={vendors}
            value={vendorId}
            onChange={setVendorId}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="orderDate">Order Date</Label>
            <DatePicker
              id="orderDate"
              value={orderDate}
              onChange={setOrderDate}
              aria-label="Order Date"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="expectedDate">
              Expected Date <OptionalTag />
            </Label>
            <DatePicker
              id="expectedDate"
              value={expectedDate}
              onChange={setExpectedDate}
              aria-label="Expected Date"
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="vessel">
            Vessel <OptionalTag />
          </Label>
          <Input
            id="vessel"
            value={vessel}
            maxLength={100}
            onChange={(e) => setVessel(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="departedDate">
              Departed <OptionalTag />
            </Label>
            <DatePicker
              id="departedDate"
              value={departedDate}
              onChange={setDepartedDate}
              aria-label="Departed"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="vendorInvoiceNumber">
              Vendor Inv. No. <OptionalTag />
            </Label>
            <Input
              id="vendorInvoiceNumber"
              value={vendorInvoiceNumber}
              maxLength={50}
              onChange={(e) => setVendorInvoiceNumber(e.target.value)}
            />
          </div>
        </div>
      </div>

      <Separator />

      <div className="space-y-4">
        <div>
          <h3 className="text-sm font-medium">Line Items</h3>
          <p className="text-muted-foreground mt-1 text-sm">
            Add products to this purchase order. Search by item number or
            description.
          </p>
        </div>

        <LineItemsScrollArea
          contentClassName="min-w-210"
          header={
            <div className={`${LINE_GRID} text-sm font-medium`}>
              <span>Item Number</span>
              <span className="text-center">New</span>
              <span>Description</span>
              <span className="text-right">Landed Cost</span>
              <span className="text-right">Qty</span>
              <span className="text-right">Unit Cost</span>
              <span className="text-right">Total</span>
              <span />
            </div>
          }
          footer={
            <div className={`${LINE_GRID} text-sm font-medium`}>
              <span className="col-span-6 text-right">Subtotal</span>
              <span className="text-right tabular-nums">
                {formatCurrency(subtotal)}
              </span>
              <span />
            </div>
          }>
          {/* Enter moves through a line's fields, then on to the next
                line; from the last line it adds a line. */}
          <div
            className="space-y-3"
            onKeyDown={(e) => moveToNextFieldOnEnter(e, addLine)}>
            {lines.map((l, lineIndex) => (
              <div key={l.key} className={`${LINE_GRID} items-center`}>
                <ProductSearchInput
                  itemNumber={l.itemNumber}
                  onUnpick={() =>
                    updateLine(l.key, {
                      productId: null,
                      itemNumber: '',
                      description: '',
                      landedCost: '',
                    })
                  }
                  onSelect={(p) => pickProduct(l.key, p)}
                  focusNext={() => qtyRefs.current.get(l.key)?.focus()}
                />

                {/* Prints as a check in the PO's "New" column. */}
                <div className="flex justify-center">
                  <Checkbox
                    aria-label={`Line ${lineIndex + 1} is a new item`}
                    checked={l.isNew}
                    onCheckedChange={(checked) =>
                      updateLine(l.key, { isNew: checked === true })
                    }
                  />
                </div>

                <span className="text-muted-foreground truncate text-sm">
                  {l.description || '—'}
                </span>

                {/* The product's cost from its product page, to cost the
                    line against. A cost never filled in shows as a dash. */}
                <span className="text-muted-foreground text-right text-sm tabular-nums">
                  {Number(l.landedCost) > 0
                    ? formatCurrency(Number(l.landedCost))
                    : '—'}
                </span>

                <Input
                  ref={(el) => {
                    if (el) qtyRefs.current.set(l.key, el);
                    else qtyRefs.current.delete(l.key);
                  }}
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  placeholder="0"
                  aria-label={`Line ${lineIndex + 1} qty`}
                  value={l.qtyOrdered === 0 ? '' : l.qtyOrdered}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    // Strip everything but digits, then coerce.
                    const digits = e.target.value.replace(/\D/g, '');
                    updateLine(l.key, {
                      qtyOrdered: digits ? Number(digits) : 0,
                    });
                  }}
                  className="h-8 text-right text-sm"
                />

                <MoneyInput
                  placeholder="0.00"
                  aria-label={`Line ${lineIndex + 1} unit cost`}
                  value={
                    Number(l.unitCost) === 0 ? null : parseMoney(l.unitCost)
                  }
                  onFocus={(e) => e.target.select()}
                  onValueChange={(value) =>
                    updateLine(l.key, {
                      unitCost: value === null ? '' : String(value),
                    })
                  }
                  className="h-8 text-right text-sm"
                />

                <span className="text-right text-sm font-medium tabular-nums">
                  {formatCurrency(l.qtyOrdered * Number(l.unitCost || 0))}
                </span>

                <div>
                  {lines.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      onClick={() => removeLine(l.key)}
                      tabIndex={-1}>
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>

                <LastCostNote lastCost={lastCostFor(l.productId)} />
              </div>
            ))}
          </div>
        </LineItemsScrollArea>

        <Button type="button" variant="outline" size="sm" onClick={addLine}>
          <Plus className="mr-2 size-4" />
          Add Line Item
        </Button>
      </div>

      <Separator />

      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="notes">
            Notes <OptionalTag />
          </Label>
          <Textarea
            id="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={4}
            maxLength={2000}
            placeholder="Internal notes for this purchase order"
          />
        </div>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="freightAmount">
              Freight <OptionalTag />
            </Label>
            <MoneyInput
              id="freightAmount"
              placeholder="0.00"
              value={parseMoney(freightAmount)}
              onValueChange={(value) =>
                setFreightAmount(value === null ? '' : String(value))
              }
            />
          </div>
          <div className="border-t pt-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular-nums">{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Freight</span>
              <span className="tabular-nums">
                {formatCurrency(Number(freightAmount || 0))}
              </span>
            </div>
            <div className="mt-1 flex justify-between font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{formatCurrency(total)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Actions, with the draft's status: pinned while the form scrolls */}
      <FormActionBar status={draftStatus}>
        <Button type="button" variant="outline" asChild>
          <Link
            href={
              isEdit && purchaseOrder
                ? `/purchase-orders/${purchaseOrder.id}`
                : '/purchase-orders'
            }>
            Cancel
          </Link>
        </Button>
        {/* Only a click creates the PO; Enter/Space on the button don't. */}
        <Button type="submit" disabled={pending} onClick={ignoreKeyboardClick}>
          {pending
            ? 'Saving…'
            : isEdit
              ? 'Save Changes'
              : 'Create Purchase Order'}
        </Button>
      </FormActionBar>
    </form>
  );
}

// What this vendor charged for the product last time, as a costing
// reference. Nothing until it's been looked up.
function LastCostNote({
  lastCost,
}: {
  lastCost: LastUnitCost | null | undefined;
}) {
  if (lastCost === undefined) return null;
  return (
    <p className="text-muted-foreground col-span-full -mt-2 text-xs">
      {lastCost ? (
        <>
          Last cost{' '}
          <span className="text-foreground font-medium">
            {formatCurrency(Number(lastCost.unitCost))}
          </span>{' '}
          on {formatDate(lastCost.orderDate)} · PO #{lastCost.poNumber}
        </>
      ) : (
        'No previous PO from this vendor'
      )}
    </p>
  );
}

function VendorSearchPicker({
  vendors,
  value,
  onChange,
}: {
  vendors: VendorOption[];
  value: string;
  onChange: (v: string) => void;
}) {
  const selected = useMemo(
    () => vendors.find((v) => String(v.id) === value) ?? null,
    [vendors, value],
  );

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return vendors.slice(0, 50);
    return vendors
      .filter(
        (v) =>
          v.name.toLowerCase().includes(q) ||
          v.vendorCode.toLowerCase().includes(q),
      )
      .slice(0, 50);
  }, [query, vendors]);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border p-3">
        <div>
          <div className="text-sm font-medium">{selected.name}</div>
          <div className="text-muted-foreground text-xs">
            {selected.vendorCode}
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            onChange('');
            setQuery('');
            setOpen(false);
          }}>
          <X className="mr-1 size-4" />
          Change
        </Button>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Search vendors by name or code…"
          className="pl-9"
        />
      </div>
      {open && filtered.length > 0 && (
        <div className="bg-popover absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border shadow-md">
          {filtered.map((v) => (
            <button
              type="button"
              key={v.id}
              onClick={() => {
                onChange(String(v.id));
                setOpen(false);
                setQuery('');
              }}
              className="hover:bg-accent flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-sm">
              <div>
                <div className="font-medium">{v.name}</div>
                <div className="text-muted-foreground text-xs">
                  {v.vendorCode}
                </div>
              </div>
              <Check className="text-muted-foreground size-4 opacity-0" />
            </button>
          ))}
        </div>
      )}
      {open && query && filtered.length === 0 && (
        <div className="bg-popover absolute z-10 mt-1 w-full rounded-md border p-3 text-sm shadow-md">
          <span className="text-muted-foreground">No vendors match.</span>
        </div>
      )}
    </div>
  );
}
