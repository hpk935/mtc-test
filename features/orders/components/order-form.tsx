'use client';

import {
  useActionState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';
import { toast } from 'sonner';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { todayIso } from '@/lib/dates';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { DatePicker } from '@/components/ui/date-picker';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { ReferenceCodeSelect } from '@/features/reference-codes/components/reference-code-select';
import type { ReferenceCodeOption } from '@/features/reference-codes/types';
import { formatDate } from '@/lib/utils';
import {
  ignoreKeyboardClick,
  moveToNextFieldOnEnter,
  preventEnterSubmit,
} from '@/lib/enter-key';
import { createOrder, updateOrder } from '../actions';
import type { LastPricePaid } from '../queries';
import type { ActionResult } from '@/types';
import { ProductSearchInput } from '@/features/products/components/product-search-input';
import { FormPageBody } from '@/components/form-page';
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
  emptyLineItem,
  initialOrderFormValues,
  orderFormDraft,
  orderFormFromDraft,
  orderFormHasChanges,
  orderFormSnapshot,
  orderFormValuesSchema,
  type CustomerInfo,
  type LineItem,
  type OrderFormInitialData,
  type OrderFormValues,
  type ShipToAddress,
} from '../order-form-values';

// --- Types ---

interface Salesperson {
  employeeId: string;
  firstName: string;
  lastName: string;
}

interface CustomerResult {
  customerNumber: string;
  customerName: string;
  primaryContactName: string | null;
  mainEmail: string;
}

// Last price paid per item for one customer. null = the customer has never
// bought the item; a missing key = not looked up yet.
interface LastPrices {
  customerNumber: string | null;
  byItem: Record<string, LastPricePaid | null>;
}

// --- Helpers ---

function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-6 md:grid-cols-[220px_1fr] lg:grid-cols-[280px_1fr]">
      <div>
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="text-muted-foreground mt-1 text-sm">{description}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}

function OptionalTag() {
  return (
    <span className="text-muted-foreground ml-1 text-xs font-normal">
      (optional)
    </span>
  );
}

function formatCurrency(value: number): string {
  return `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function lineTotal(item: LineItem): number {
  const effectivePrice = item.discount > 0 ? item.discount : item.unitPrice;
  return Math.max(0, Math.round(item.qtyOrdered * effectivePrice * 100) / 100);
}

// Whether `error` is Next.js navigating (e.g. a redirect), not a failure.
function isNextNavigation(error: unknown): boolean {
  try {
    unstable_rethrow(error);
    return false;
  } catch {
    return true;
  }
}

// --- Debounced search hook ---

function useDebouncedSearch<T>(
  fetchFn: (query: string) => Promise<T[]>,
  delay = 300,
) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<T[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(null);
  const suppressRef = useRef(false);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (suppressRef.current) {
      suppressRef.current = false;
      return;
    }
    if (query.trim().length < 2) {
      setResults([]);
      setIsOpen(false);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      setIsLoading(true);
      try {
        const data = await fetchFn(query.trim());
        setResults(data);
        setIsOpen(true);
      } finally {
        setIsLoading(false);
      }
    }, delay);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, fetchFn, delay]);

  const close = useCallback(() => setIsOpen(false), []);
  const reset = useCallback(() => {
    suppressRef.current = true;
    setQuery('');
    setResults([]);
    setIsOpen(false);
  }, []);
  const setDisplayValue = useCallback((value: string) => {
    suppressRef.current = true;
    setQuery(value);
    setResults([]);
    setIsOpen(false);
  }, []);

  return {
    query,
    setQuery,
    results,
    isOpen,
    isLoading,
    close,
    reset,
    setDisplayValue,
  };
}

// --- Props ---

interface OrderFormProps {
  salespersons: Salesperson[];
  termOptions: ReferenceCodeOption[];
  freightTermOptions: ReferenceCodeOption[];
  orderNumber?: string;
  initialData?: OrderFormInitialData;
}

const initialState: ActionResult = { success: false, error: '' };

// --- Component ---

export function OrderForm(props: OrderFormProps) {
  const { orderNumber, initialData } = props;
  const editingOrderNumber = orderNumber && initialData ? orderNumber : null;

  // The form's values with nothing changed: the saved order, or a new one.
  const baseline = useMemo(
    () => initialOrderFormValues(initialData, todayIso()),
    [initialData],
  );
  const draft = useFormDraft({
    key: editingOrderNumber ? `order:${editingOrderNumber}` : 'order:new',
    base: editingOrderNumber ? orderFormSnapshot(baseline) : '',
    schema: orderFormValuesSchema,
  });

  return (
    <OrderFormFields
      // Restoring or discarding a draft starts the form over from its values.
      key={draft.restored ? 'draft' : 'saved'}
      {...props}
      baseline={baseline}
      draft={draft}
    />
  );
}

function OrderFormFields({
  salespersons,
  termOptions,
  freightTermOptions,
  orderNumber,
  initialData,
  baseline,
  draft,
}: OrderFormProps & {
  baseline: OrderFormValues;
  draft: FormDraft<OrderFormValues>;
}) {
  const isEdit = !!orderNumber && !!initialData;
  const initial = draft.restored
    ? orderFormFromDraft(draft.restored.values, baseline)
    : baseline;

  // --- Customer state ---
  const [customer, setCustomer] = useState<CustomerInfo | null>(
    initial.customer,
  );
  const [shipToId, setShipToId] = useState(initial.shipToId);
  const [selectedShipTo, setSelectedShipTo] = useState<ShipToAddress | null>(
    initial.shipTo,
  );
  const [shipToQuery, setShipToQuery] = useState('');
  const [shipToResults, setShipToResults] = useState<ShipToAddress[]>([]);
  const [shipToOpen, setShipToOpen] = useState(false);
  const [shipToTotal, setShipToTotal] = useState(0);
  const [shipToPage, setShipToPage] = useState(1);
  const [shipToTotalPages, setShipToTotalPages] = useState(0);
  const [shipToFilteredTotal, setShipToFilteredTotal] = useState(0);
  const [shipToLoading, setShipToLoading] = useState(false);
  const [shipToFavoritesOnly, setShipToFavoritesOnly] = useState(false);
  const shipToDebounceRef = useRef<ReturnType<typeof setTimeout>>(null);
  const shipToContainerRef = useRef<HTMLDivElement>(null);

  // --- Order header state ---
  const [salespersonCode, setSalespersonCode] = useState(
    initial.salespersonCode,
  );
  const [orderDate, setOrderDate] = useState(initial.orderDate);
  const [customerPoReference, setCustomerPoReference] = useState(
    initial.customerPoReference,
  );
  const [freightTerm, setFreightTerm] = useState(initial.freightTerm);
  const [termCode, setTermCode] = useState(initial.termCode);
  const [freightAmount, setFreightAmount] = useState(initial.freightAmount);
  const [salesTaxAmount, setSalesTaxAmount] = useState(initial.salesTaxAmount);
  const [shippingNote, setShippingNote] = useState(initial.shippingNote);

  // --- Line items state ---
  // A draft's stock available may be long out of date: show it as unknown.
  const [lineItems, setLineItems] = useState<LineItem[]>(() =>
    draft.restored
      ? initial.lineItems.map((li) => ({ ...li, qtyAvailable: null }))
      : initial.lineItems,
  );

  // --- Unsaved changes: autosaved as a draft, warned about on leaving ---
  const values = useMemo<OrderFormValues>(
    () => ({
      customer,
      shipToId,
      shipTo: selectedShipTo,
      salespersonCode,
      orderDate,
      customerPoReference,
      freightTerm,
      termCode,
      freightAmount,
      salesTaxAmount,
      shippingNote,
      lineItems,
    }),
    [
      customer,
      shipToId,
      selectedShipTo,
      salespersonCode,
      orderDate,
      customerPoReference,
      freightTerm,
      termCode,
      freightAmount,
      salesTaxAmount,
      shippingNote,
      lineItems,
    ],
  );
  const unsaved = orderFormHasChanges(values, baseline);
  const draftValues = useMemo(
    () => orderFormDraft(values, baseline),
    [values, baseline],
  );
  const { markSaved, discardDraft, leaveDialog, draftStatus } =
    useUnsavedChanges({ draft, values: draftValues, unsaved });

  const save = isEdit ? updateOrder.bind(null, orderNumber) : createOrder;
  const [state, formAction, pending] = useActionState(
    async (prev: ActionResult, formData: FormData) => {
      try {
        return await save(prev, formData);
      } catch (error) {
        // Saving redirects to the order, which Next.js signals by throwing.
        if (isNextNavigation(error)) markSaved();
        throw error;
      }
    },
    initialState,
  );

  const selectedCustomerNumber = customer?.customerNumber ?? null;

  // --- Last price paid (reference for pricing each line) ---
  const selectedItemsKey = [
    ...new Set(lineItems.map((li) => li.itemNumber).filter(Boolean)),
  ]
    .sort()
    .join('\n');
  const [lastPrices, setLastPrices] = useState<LastPrices>({
    customerNumber: null,
    byItem: {},
  });

  useEffect(() => {
    if (!selectedCustomerNumber || !selectedItemsKey) return;
    const known =
      lastPrices.customerNumber === selectedCustomerNumber
        ? lastPrices.byItem
        : {};
    const missing = selectedItemsKey
      .split('\n')
      .filter((itemNumber) => !(itemNumber in known));
    if (missing.length === 0) return;

    let cancelled = false;
    const params = new URLSearchParams();
    for (const itemNumber of missing) params.append('items', itemNumber);
    fetch(
      `/api/customers/${encodeURIComponent(selectedCustomerNumber)}/last-prices?${params}`,
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json?.data) return;
        const found = new Map(
          (json.data as LastPricePaid[]).map((r) => [r.itemNumber, r]),
        );
        setLastPrices((prev) => {
          const byItem =
            prev.customerNumber === selectedCustomerNumber
              ? { ...prev.byItem }
              : {};
          for (const itemNumber of missing) {
            byItem[itemNumber] = found.get(itemNumber) ?? null;
          }
          return { customerNumber: selectedCustomerNumber, byItem };
        });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCustomerNumber, selectedItemsKey, lastPrices]);

  function lastPriceFor(itemNumber: string) {
    if (!itemNumber || lastPrices.customerNumber !== selectedCustomerNumber) {
      return undefined;
    }
    return lastPrices.byItem[itemNumber];
  }

  // Opened with a customer chosen (a saved order, or a restored draft): load
  // how many ship-to addresses it has, and the chosen one if not known yet.
  const initialCustomerNumber = initial.customer?.customerNumber;
  const initialShipToId = initial.shipToId;
  useEffect(() => {
    if (!initialCustomerNumber) return;
    fetch(
      `/api/customers/${encodeURIComponent(initialCustomerNumber)}/ship-to?pageSize=100`,
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.data) {
          const match = (json.data as ShipToAddress[]).find(
            (a) => a.shipToId === initialShipToId,
          );
          // Keep an address picked while this was loading.
          if (match) setSelectedShipTo((picked) => picked ?? match);
          setShipToTotal(json.total ?? 0);
        }
      });
  }, [initialCustomerNumber, initialShipToId]);

  // --- Customer search ---
  const fetchCustomers = useCallback(async (q: string) => {
    const res = await fetch(
      `/api/customers?search=${encodeURIComponent(q)}&pageSize=8`,
    );
    if (!res.ok) return [];
    const json = await res.json();
    return (json.data?.customers ?? []) as CustomerResult[];
  }, []);

  const customerSearch = useDebouncedSearch(fetchCustomers);
  const customerContainerRef = useRef<HTMLDivElement>(null);

  // Show the customer the form opened with (a saved order, or a draft).
  useEffect(() => {
    if (initial.customer) {
      customerSearch.setDisplayValue(
        `${initial.customer.customerName} (${initial.customer.customerNumber})`,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        customerContainerRef.current &&
        !customerContainerRef.current.contains(e.target as Node)
      ) {
        customerSearch.close();
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [customerSearch]);

  async function selectCustomer(customerNumber: string) {
    customerSearch.close();
    // Fetch full customer details + ship-to addresses
    const [custRes, shipRes] = await Promise.all([
      fetch(`/api/customers/${encodeURIComponent(customerNumber)}`),
      fetch(`/api/customers/${encodeURIComponent(customerNumber)}/ship-to`),
    ]);

    if (custRes.ok) {
      const json = await custRes.json();
      const c = json.data;
      if (c) {
        const info: CustomerInfo = {
          customerNumber: c.customerNumber,
          customerName: c.customerName,
          termCode: c.termCode ?? '',
          salespersonCode: c.salespersonCode ?? '',
          defaultFreightTerm: c.defaultFreightTerm ?? '',
        };
        setCustomer(info);
        customerSearch.setDisplayValue(
          `${c.customerName} (${c.customerNumber})`,
        );
        // Auto-fill from customer defaults
        if (info.salespersonCode) setSalespersonCode(info.salespersonCode);
        // A retired customer default can't be used here, so staff choose instead.
        setTermCode(
          termOptions.some((o) => o.code === info.termCode)
            ? info.termCode
            : '',
        );
        setFreightTerm(
          freightTermOptions.some((o) => o.code === info.defaultFreightTerm)
            ? info.defaultFreightTerm
            : '',
        );
      }
    }

    if (shipRes.ok) {
      const json = await shipRes.json();
      const total = json.total ?? 0;
      setShipToTotal(total);
      const addresses = (json.data ?? []) as ShipToAddress[];
      // Auto-select if only one address total
      if (total === 1 && addresses.length === 1) {
        setShipToId(addresses[0].shipToId);
        setSelectedShipTo(addresses[0]);
      } else {
        setShipToId('');
        setSelectedShipTo(null);
      }
    }
  }

  function clearCustomer() {
    setCustomer(null);
    setShipToId('');
    setSelectedShipTo(null);
    setShipToQuery('');
    setShipToResults([]);
    setShipToOpen(false);
    setShipToTotal(0);
    setShipToPage(1);
    setShipToTotalPages(0);
    setShipToFilteredTotal(0);
    setShipToFavoritesOnly(false);
    setSalespersonCode('');
    setTermCode('');
    setFreightTerm('');
    customerSearch.reset();
  }

  // --- Line item handlers ---
  function addLineItem() {
    setLineItems((prev) => [...prev, emptyLineItem()]);
  }

  function removeLineItem(key: string) {
    setLineItems((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((item) => item.key !== key);
    });
  }

  function updateLineItem(
    key: string,
    field: keyof LineItem,
    value: string | number,
  ) {
    setLineItems((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, [field]: value } : item,
      ),
    );
  }

  // --- Ship-to search ---
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        shipToContainerRef.current &&
        !shipToContainerRef.current.contains(e.target as Node)
      ) {
        setShipToOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function fetchShipToAddresses(
    search?: string,
    page = 1,
    favoritesOnly = shipToFavoritesOnly,
  ) {
    if (!customer) return;
    setShipToLoading(true);
    const params = new URLSearchParams({ pageSize: '20', page: String(page) });
    if (search && search.trim().length > 0) {
      params.set('search', search.trim());
    }
    if (favoritesOnly) {
      params.set('favoritesOnly', 'true');
    }
    fetch(
      `/api/customers/${encodeURIComponent(customer.customerNumber)}/ship-to?${params}`,
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.data) {
          setShipToResults(json.data as ShipToAddress[]);
          setShipToTotal(json.total ?? 0);
          setShipToFilteredTotal(json.filteredTotal ?? 0);
          setShipToTotalPages(json.totalPages ?? 0);
          setShipToPage(json.page ?? 1);
          setShipToOpen(true);
        }
      })
      .finally(() => setShipToLoading(false));
  }

  function handleShipToSearch(value: string) {
    setShipToQuery(value);
    setShipToPage(1);
    if (shipToDebounceRef.current) clearTimeout(shipToDebounceRef.current);
    shipToDebounceRef.current = setTimeout(() => {
      fetchShipToAddresses(value, 1);
    }, 300);
  }

  function handleShipToPage(newPage: number) {
    setShipToPage(newPage);
    fetchShipToAddresses(shipToQuery, newPage);
  }

  function handleShipToFocus() {
    if (!selectedShipTo && customer) {
      fetchShipToAddresses(shipToQuery);
    }
  }

  function toggleShipToFavorites() {
    const next = !shipToFavoritesOnly;
    setShipToFavoritesOnly(next);
    setShipToPage(1);
    fetchShipToAddresses(shipToQuery, 1, next);
  }

  function selectShipTo(addr: ShipToAddress) {
    setShipToId(addr.shipToId);
    setSelectedShipTo(addr);
    setShipToQuery('');
    setShipToResults([]);
    setShipToOpen(false);
  }

  function clearShipTo() {
    setShipToId('');
    setSelectedShipTo(null);
    setShipToQuery('');
    setShipToResults([]);
    setShipToOpen(false);
    setShipToPage(1);
    setShipToTotalPages(0);
    setShipToFilteredTotal(0);
    setShipToFavoritesOnly(false);
  }

  // --- Totals ---
  const subtotal = lineItems.reduce((sum, item) => sum + lineTotal(item), 0);
  const totalWeight = lineItems.reduce(
    (sum, item) =>
      sum + (item.unitWeight ? item.qtyOrdered * item.unitWeight : 0),
    0,
  );
  const freight = Number(freightAmount) || 0;
  const tax = Number(salesTaxAmount) || 0;
  const total = subtotal + freight + tax;

  // --- Toast for action results ---
  useEffect(() => {
    if (!state.success && state.error) {
      toast.error(state.error);
    }
  }, [state]);

  // --- Submit handler ---
  function handleSubmit(formData: FormData) {
    // Client-side guards. Server re-validates with Zod regardless.
    if (!customer) {
      toast.error('Please select a customer.');
      return;
    }
    if (!shipToId) {
      toast.error('Please select a ship-to address.');
      return;
    }
    if (!salespersonCode) {
      toast.error('Please select a salesperson.');
      return;
    }
    if (!orderDate) {
      toast.error('Please select an order date.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(orderDate)) {
      toast.error('Order date must be a valid date.');
      return;
    }
    if (freight < 0 || Number.isNaN(freight)) {
      toast.error('Freight amount must be 0 or greater.');
      return;
    }
    if (tax < 0 || Number.isNaN(tax)) {
      toast.error('Sales tax must be 0 or greater.');
      return;
    }

    // Typing in a line's product box clears its product but keeps its price
    // and discount, so the line still counts toward the total. Don't silently
    // drop it.
    const unselectedLineIndex = lineItems.findIndex(
      (li) => li.itemNumber.trim() === '' && lineTotal(li) > 0,
    );
    if (unselectedLineIndex !== -1) {
      toast.error(
        `Line ${unselectedLineIndex + 1} has no product selected. Pick a product${lineItems.length > 1 ? ' or remove the line' : ''}.`,
      );
      return;
    }

    const cleanedLineItems = lineItems
      .filter((li) => li.itemNumber.trim() !== '')
      .map((li) => ({
        itemNumber: li.itemNumber.trim(),
        qtyOrdered: li.qtyOrdered,
        unitPrice: li.unitPrice,
        discount: li.discount,
      }));

    if (cleanedLineItems.length === 0) {
      toast.error('Please add at least one line item.');
      return;
    }
    if (
      cleanedLineItems.some(
        (li) => !Number.isFinite(li.qtyOrdered) || li.qtyOrdered < 1,
      )
    ) {
      toast.error('Each line item must have a quantity of at least 1.');
      return;
    }
    if (!cleanedLineItems.some((li) => li.qtyOrdered > 0)) {
      toast.error(
        'At least one line item must have a quantity greater than 0.',
      );
      return;
    }
    if (
      cleanedLineItems.some(
        (li) => !Number.isFinite(li.unitPrice) || li.unitPrice < 0,
      )
    ) {
      toast.error('Line item price must be 0 or greater.');
      return;
    }
    if (
      cleanedLineItems.some(
        (li) => !Number.isFinite(li.discount) || li.discount < 0,
      )
    ) {
      toast.error('Line item discount must be 0 or greater.');
      return;
    }

    const orderData = {
      customerNumber: customer.customerNumber,
      salespersonCode,
      orderDate,
      customerPoReference,
      freightTerm,
      shipToId,
      termCode,
      freightAmount: freight,
      salesTaxAmount: tax,
      shippingNote,
      lineItems: cleanedLineItems,
    };
    formData.set('orderData', JSON.stringify(orderData));
    formAction(formData);
  }

  return (
    <form
      action={handleSubmit}
      onKeyDown={preventEnterSubmit}
      className="flex min-h-0 flex-1 flex-col">
      <LeavePageDialog {...leaveDialog} />
      <FormPageBody>
        {draft.restored && unsaved && (
          <DraftRestoredNotice
            savedAt={draft.restored.savedAt}
            onDiscard={discardDraft}
          />
        )}
        {/* Customer Selection */}
        <FormSection
          title="Customer"
          description="Search and select the customer for this order.">
          <div className="relative sm:col-span-2" ref={customerContainerRef}>
            <Label htmlFor="customerSearch">Customer</Label>
            <div className="relative mt-2">
              <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
              <Input
                id="customerSearch"
                placeholder="Search by name, number, or zip..."
                value={customerSearch.query}
                onChange={(e) => customerSearch.setQuery(e.target.value)}
                onFocus={() =>
                  customerSearch.results.length > 0 &&
                  !customer &&
                  customerSearch.setQuery(customerSearch.query)
                }
                className="pr-10 pl-10"
                disabled={!!customer}
              />
              {customer && (
                <button
                  type="button"
                  onClick={clearCustomer}
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-3 -translate-y-1/2">
                  <X className="size-4" />
                </button>
              )}
            </div>
            {customerSearch.isOpen && customerSearch.results.length > 0 && (
              <div className="bg-popover border-border absolute top-full z-50 mt-1 w-full rounded-lg border shadow-lg">
                {customerSearch.results.map((r) => (
                  <button
                    key={r.customerNumber}
                    type="button"
                    className="hover:bg-accent flex w-full items-center justify-between px-4 py-3 text-left text-sm first:rounded-t-lg last:rounded-b-lg"
                    onClick={() => selectCustomer(r.customerNumber)}>
                    <div>
                      <div className="font-medium">{r.customerName}</div>
                      {r.primaryContactName && (
                        <div className="text-muted-foreground text-xs">
                          {r.primaryContactName}
                        </div>
                      )}
                    </div>
                    <span className="text-muted-foreground text-xs">
                      {r.customerNumber}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {customerSearch.isOpen &&
              customerSearch.query.trim().length >= 2 &&
              customerSearch.results.length === 0 &&
              !customerSearch.isLoading && (
                <div className="bg-popover border-border absolute top-full z-50 mt-1 w-full rounded-lg border p-4 shadow-lg">
                  <p className="text-muted-foreground text-center text-sm">
                    No customers found.
                  </p>
                </div>
              )}
          </div>

          {customer && shipToTotal > 0 && (
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="shipToSearch">
                Ship To Address
                <span className="text-muted-foreground ml-2 text-xs font-normal">
                  {shipToTotal} location{shipToTotal !== 1 ? 's' : ''}
                </span>
              </Label>

              {selectedShipTo ? (
                <div className="bg-muted/50 flex items-center justify-between rounded-lg border px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm font-medium">
                      {selectedShipTo.isFavorite && (
                        <Star className="size-3.5 fill-amber-400 text-amber-400" />
                      )}
                      {selectedShipTo.locationName}
                    </div>
                    <div className="text-muted-foreground text-xs">
                      {selectedShipTo.address1}, {selectedShipTo.city},{' '}
                      {selectedShipTo.stateCode} {selectedShipTo.postalCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={clearShipTo}
                    className="text-muted-foreground hover:text-foreground ml-2 shrink-0">
                    <X className="size-4" />
                  </button>
                </div>
              ) : (
                <div className="relative" ref={shipToContainerRef}>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                      <Input
                        id="shipToSearch"
                        placeholder="Search by name, address, city, or zip..."
                        value={shipToQuery}
                        onChange={(e) => handleShipToSearch(e.target.value)}
                        onFocus={handleShipToFocus}
                        className="pl-10"
                      />
                    </div>
                    <Button
                      type="button"
                      variant={shipToFavoritesOnly ? 'default' : 'outline'}
                      size="icon"
                      className="shrink-0"
                      onClick={toggleShipToFavorites}
                      title={
                        shipToFavoritesOnly
                          ? 'Show all addresses'
                          : 'Show favorites only'
                      }>
                      <Star
                        className={`size-4 ${shipToFavoritesOnly ? 'fill-current' : ''}`}
                      />
                    </Button>
                  </div>
                  {shipToOpen && shipToResults.length > 0 && (
                    <div className="bg-popover border-border absolute top-full z-50 mt-1 w-full rounded-lg border shadow-lg">
                      <div className="max-h-64 overflow-y-auto">
                        {shipToResults.map((addr) => (
                          <button
                            key={addr.shipToId}
                            type="button"
                            className="hover:bg-accent flex w-full items-start gap-2 px-4 py-2.5 text-left text-sm"
                            onClick={() => selectShipTo(addr)}>
                            {addr.isFavorite && (
                              <Star className="mt-0.5 size-3.5 shrink-0 fill-amber-400 text-amber-400" />
                            )}
                            <div className="min-w-0 flex-1">
                              <span className="font-medium">
                                {addr.locationName}
                              </span>
                              <span className="text-muted-foreground block text-xs">
                                {addr.address1}, {addr.city}, {addr.stateCode}{' '}
                                {addr.postalCode}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                      {/* Pagination footer */}
                      <div className="border-t px-3 py-2">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground text-xs">
                            {shipToFilteredTotal} result
                            {shipToFilteredTotal !== 1 ? 's' : ''}
                            {shipToQuery.trim() &&
                            shipToFilteredTotal !== shipToTotal
                              ? ` (of ${shipToTotal})`
                              : ''}
                          </span>
                          {shipToTotalPages > 1 && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={shipToPage <= 1 || shipToLoading}
                                className="hover:bg-accent rounded p-0.5 disabled:pointer-events-none disabled:opacity-50"
                                onClick={() =>
                                  handleShipToPage(shipToPage - 1)
                                }>
                                <ChevronLeft className="size-4" />
                              </button>
                              <span className="text-muted-foreground min-w-12 text-center text-xs">
                                {shipToPage} / {shipToTotalPages}
                              </span>
                              <button
                                type="button"
                                disabled={
                                  shipToPage >= shipToTotalPages ||
                                  shipToLoading
                                }
                                className="hover:bg-accent rounded p-0.5 disabled:pointer-events-none disabled:opacity-50"
                                onClick={() =>
                                  handleShipToPage(shipToPage + 1)
                                }>
                                <ChevronRight className="size-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                  {shipToOpen &&
                    shipToQuery.trim().length >= 2 &&
                    shipToResults.length === 0 &&
                    !shipToLoading && (
                      <div className="bg-popover border-border absolute top-full z-50 mt-1 w-full rounded-lg border p-4 shadow-lg">
                        <p className="text-muted-foreground text-center text-sm">
                          No addresses found.
                        </p>
                      </div>
                    )}
                </div>
              )}
            </div>
          )}
        </FormSection>

        <Separator />

        {/* Order Details */}
        <FormSection
          title="Order Details"
          description="Date, PO reference, sales rep, and shipping terms.">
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
            <Label htmlFor="customerPoReference">
              Customer PO # <OptionalTag />
            </Label>
            <Input
              id="customerPoReference"
              placeholder="e.g. PO-12345"
              value={customerPoReference}
              onChange={(e) => setCustomerPoReference(e.target.value)}
              maxLength={50}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="salespersonCode">Salesperson</Label>
            <Select
              value={salespersonCode}
              onValueChange={setSalespersonCode}
              required>
              <SelectTrigger id="salespersonCode">
                <SelectValue placeholder="Select salesperson" />
              </SelectTrigger>
              <SelectContent>
                {salespersons.map((sp) => (
                  <SelectItem key={sp.employeeId} value={sp.employeeId}>
                    {sp.firstName} {sp.lastName} ({sp.employeeId})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <ReferenceCodeSelect
            id="freightTerm"
            label={
              <>
                Freight Term <OptionalTag />
              </>
            }
            placeholder="Select freight term"
            noneLabel="None"
            options={freightTermOptions}
            value={freightTerm}
            onValueChange={setFreightTerm}
          />
          <ReferenceCodeSelect
            id="termCode"
            label="Payment Terms"
            placeholder="Select payment terms"
            options={termOptions}
            value={termCode}
            onValueChange={setTermCode}
          />
        </FormSection>

        <Separator />

        {/* Line Items */}
        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-medium">Line Items</h3>
            <p className="text-muted-foreground mt-1 text-sm">
              Add products to this order. Search by item number or description.
            </p>
          </div>

          {/* Horizontal scroll on narrow screens. pb-66 reserves vertical
            room (~264px) for the product-search dropdown (max-h-64 + mt-1)
            so it isn't clipped by the overflow-x container. */}
          <div className="-mx-4 overflow-x-auto px-4 pb-52 sm:mx-0 sm:px-0">
            <div className="min-w-230 space-y-3">
              {/* Header */}
              <div className="border-b pb-2">
                <div className="grid grid-cols-[minmax(120px,1fr)_minmax(120px,2fr)_64px_56px_88px_88px_80px_72px_88px_36px] gap-3 text-sm font-medium">
                  <span>Item Number</span>
                  <span>Description</span>
                  <span className="text-right">Qty</span>
                  <span className="text-right">Avail</span>
                  <span className="text-right">Inner Price</span>
                  <span className="text-right">Case Price</span>
                  <span className="text-right">Discount</span>
                  <span className="text-right">Weight</span>
                  <span className="text-right">Total</span>
                  <span />
                </div>
              </div>

              {/* Rows. Enter moves through a line's fields, then on to the
                next line; from the last line it adds a line. */}
              <div
                className="space-y-3"
                onKeyDown={(e) => moveToNextFieldOnEnter(e, addLineItem)}>
                {lineItems.map((item) => (
                  <LineItemRow
                    key={item.key}
                    item={item}
                    lastPrice={lastPriceFor(item.itemNumber)}
                    onUpdate={(field, value) =>
                      updateLineItem(item.key, field, value)
                    }
                    onRemove={() => removeLineItem(item.key)}
                    canRemove={lineItems.length > 1}
                  />
                ))}
              </div>

              {/* Subtotal + Total Weight */}
              <div className="space-y-1 border-t pt-3">
                <div className="grid grid-cols-[minmax(120px,1fr)_minmax(120px,2fr)_64px_56px_88px_88px_80px_72px_88px_36px] gap-3 text-sm font-medium">
                  <span className="col-span-8 text-right">Total Weight</span>
                  <span className="text-right">
                    {totalWeight.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    lbs
                  </span>
                  <span />
                </div>
                <div className="grid grid-cols-[minmax(120px,1fr)_minmax(120px,2fr)_64px_56px_88px_88px_80px_72px_88px_36px] gap-3 text-sm font-medium">
                  <span className="col-span-8 text-right">Subtotal</span>
                  <span className="text-right">{formatCurrency(subtotal)}</span>
                  <span />
                </div>
              </div>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addLineItem}>
            <Plus className="mr-2 size-4" />
            Add Line Item
          </Button>
        </div>

        <Separator />

        {/* Totals & Notes */}
        <FormSection
          title="Totals & Notes"
          description="Freight, tax, and any shipping instructions.">
          <div className="space-y-2">
            <Label htmlFor="freightAmount">Freight Amount</Label>
            <Input
              id="freightAmount"
              type="number"
              min={0}
              step="0.01"
              value={freightAmount}
              onChange={(e) => setFreightAmount(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="salesTaxAmount">Sales Tax</Label>
            <Input
              id="salesTaxAmount"
              type="number"
              min={0}
              step="0.01"
              value={salesTaxAmount}
              onChange={(e) => setSalesTaxAmount(e.target.value)}
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <div className="flex items-center justify-between rounded-lg border p-4">
              <span className="text-lg font-semibold">Order Total</span>
              <span className="text-lg font-bold">{formatCurrency(total)}</span>
            </div>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="shippingNote">
              Shipping Note <OptionalTag />
            </Label>
            <Textarea
              id="shippingNote"
              placeholder="Special shipping instructions..."
              value={shippingNote}
              onChange={(e) => setShippingNote(e.target.value)}
              rows={3}
            />
          </div>
        </FormSection>
      </FormPageBody>

      {/* Actions, with the draft's status: stay put while the fields scroll */}
      <FormActionBar status={draftStatus}>
        <Button variant="outline" asChild>
          <Link href={isEdit ? `/orders/${orderNumber}` : '/orders'}>
            Cancel
          </Link>
        </Button>
        {/* Only a click creates the order; Enter/Space on the button don't. */}
        <Button
          type="submit"
          disabled={pending || !customer}
          onClick={ignoreKeyboardClick}>
          {pending
            ? isEdit
              ? 'Saving...'
              : 'Creating...'
            : isEdit
              ? 'Save Changes'
              : 'Create Order'}
        </Button>
      </FormActionBar>
    </form>
  );
}

// --- Line Item Row (with product search) ---

function LineItemRow({
  item,
  lastPrice,
  onUpdate,
  onRemove,
  canRemove,
}: {
  item: LineItem;
  lastPrice: LastPricePaid | null | undefined;
  onUpdate: (field: keyof LineItem, value: string | number) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const qtyRef = useRef<HTMLInputElement>(null);
  return (
    <div className="grid grid-cols-[minmax(120px,1fr)_minmax(120px,2fr)_64px_56px_88px_88px_80px_72px_88px_36px] items-center gap-3">
      {/* Product search */}
      <ProductSearchInput
        itemNumber={item.itemNumber}
        onUnpick={() => {
          onUpdate('itemNumber', '');
          onUpdate('description', '');
        }}
        onSelect={(product) => {
          onUpdate('itemNumber', product.itemNumber);
          onUpdate('description', product.description);
          onUpdate('unitPrice', Number(product.casePrice));
          onUpdate('qtyAvailable', product.qtyAvailable);
          onUpdate('innerCasePrice', Number(product.minimumPackPrice));
          const unitWt =
            product.maxQty > 0
              ? Number(product.caseWeight) / product.maxQty
              : 0;
          onUpdate('unitWeight', Math.round(unitWt * 10000) / 10000);
        }}
        focusNext={() => qtyRef.current?.focus()}
      />

      {/* Description */}
      <span className="text-muted-foreground truncate text-sm">
        {item.description || '—'}
      </span>

      {/* Quantity */}
      <Input
        ref={qtyRef}
        type="number"
        min={1}
        value={item.qtyOrdered}
        onChange={(e) => onUpdate('qtyOrdered', Number(e.target.value) || 1)}
        onFocus={(e) => e.target.select()}
        className="h-8 text-right text-sm"
      />

      {/* Available Qty */}
      <span
        className={`text-right text-sm ${item.qtyAvailable !== null && item.qtyAvailable < item.qtyOrdered ? 'text-destructive font-medium' : 'text-muted-foreground'}`}>
        {item.qtyAvailable !== null ? item.qtyAvailable : '—'}
      </span>

      {/* Inner Case Price (read-only reference) */}
      <span className="text-muted-foreground text-right text-sm">
        {item.innerCasePrice !== null
          ? formatCurrency(item.innerCasePrice)
          : '—'}
      </span>

      {/* Unit Price (read-only, set from product) */}
      <span className="text-right text-sm">
        {item.unitPrice ? formatCurrency(item.unitPrice) : '—'}
      </span>

      {/* Discount */}
      <Input
        type="number"
        min={0}
        step="0.01"
        value={item.discount === 0 ? '' : item.discount}
        onChange={(e) => onUpdate('discount', Number(e.target.value) || 0)}
        onFocus={(e) => e.target.select()}
        className="h-8 text-right text-sm"
      />

      {/* Line Weight */}
      <span className="text-muted-foreground text-right text-sm">
        {item.unitWeight != null
          ? (item.qtyOrdered * item.unitWeight).toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })
          : '—'}
      </span>

      {/* Line Total */}
      <span className="text-right text-sm font-medium">
        {formatCurrency(lineTotal(item))}
      </span>

      {/* Remove */}
      <div>
        {canRemove && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={onRemove}
            tabIndex={-1}>
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>
      {item.itemNumber && lastPrice !== undefined && (
        <LastPriceNote lastPrice={lastPrice} />
      )}
    </div>
  );
}

// What this customer paid for the item last time, as a pricing reference.
function LastPriceNote({ lastPrice }: { lastPrice: LastPricePaid | null }) {
  return (
    <p className="text-muted-foreground col-span-full -mt-2 text-xs">
      {lastPrice ? (
        <>
          Last paid{' '}
          <span className="text-foreground font-medium">
            {formatCurrency(Number(lastPrice.price))}
          </span>{' '}
          on {formatDate(lastPrice.invoiceDate)} · Invoice #
          {lastPrice.invoiceNumber}
        </>
      ) : (
        'No previous purchase by this customer'
      )}
    </p>
  );
}
