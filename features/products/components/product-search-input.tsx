'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover';
import { bestProductMatchIndex } from '@/lib/product-search';
import type { ProductListItem } from '../queries';

export type ProductSearchResult = ProductListItem;

async function fetchProducts(
  query: string,
): Promise<ProductSearchResult[] | null> {
  const res = await fetch(
    `/api/products?search=${encodeURIComponent(query)}&pageSize=8`,
  );
  if (!res.ok) return null;
  const json = await res.json();
  return (json.data?.products ?? []) as ProductSearchResult[];
}

// The product box at the start of a line-item row, shared by the order and
// purchase order forms so both add items the same way: type an item # or
// description, then Tab / Enter (or click) to pick; focus then moves on.
export function ProductSearchInput({
  itemNumber,
  onSelect,
  onUnpick,
  focusNext,
}: {
  // The row's picked product, or '' while none is picked.
  itemNumber: string;
  // Return false to refuse the pick; the box is then emptied.
  onSelect: (product: ProductSearchResult) => boolean | void;
  // Called on every keystroke: typing in the box un-picks the row's product.
  onUnpick: () => void;
  // Focus the row's next field: after a pick, or Enter with nothing to pick.
  focusNext: () => void;
}) {
  const [query, setQuery] = useState(itemNumber);
  const [results, setResults] = useState<ProductSearchResult[]>([]);
  // The query `results` were fetched for, so a Tab pressed before the
  // debounced search lands doesn't pick a product from an older query.
  const [resultsQuery, setResultsQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(null);
  // Bumped on every search and every pick; a response whose number is no
  // longer current is dropped.
  const requestSeq = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  // State, not a ref: the results mount a render or two after opening, and
  // the highlighted product is scrolled to once they're there.
  const [resultsList, setResultsList] = useState<HTMLDivElement | null>(null);

  // Auto-focus the product search input when a new empty row is mounted
  useEffect(() => {
    if (!itemNumber) {
      inputRef.current?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the highlighted product in view, scrolling only the results list.
  useEffect(() => {
    const option =
      resultsList?.querySelectorAll<HTMLElement>('[role="option"]')[
        highlightedIndex
      ];
    if (!resultsList || !option) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < resultsList.scrollTop) {
      resultsList.scrollTop = top;
    } else if (bottom > resultsList.scrollTop + resultsList.clientHeight) {
      resultsList.scrollTop = bottom - resultsList.clientHeight;
    }
  }, [highlightedIndex, resultsList]);

  function handleChange(value: string) {
    setQuery(value);
    onUnpick();
    setHighlightedIndex(-1);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    const seq = ++requestSeq.current;
    const q = value.trim();
    if (q.length < 2) {
      setResults([]);
      setResultsQuery('');
      setIsOpen(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      const products = await fetchProducts(q);
      if (seq !== requestSeq.current || !products) return;
      setResults(products);
      setResultsQuery(q);
      setIsOpen(true);
      setHighlightedIndex(bestProductMatchIndex(products, q));
    }, 300);
  }

  // Tab / Enter in the product box: take the highlighted product, or — if the
  // results for what's typed haven't arrived yet — search now and take the
  // best match.
  async function acceptSearch() {
    const q = query.trim();
    if (resultsQuery === q && results.length > 0) {
      selectProduct(results[highlightedIndex >= 0 ? highlightedIndex : 0]);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const seq = ++requestSeq.current;
    const products = resultsQuery === q ? results : await fetchProducts(q);
    if (seq !== requestSeq.current) return;
    if (!products || products.length === 0) {
      setResults([]);
      setResultsQuery(q);
      setIsOpen(false);
      toast.error(`No product matches "${q}".`);
      return;
    }
    selectProduct(products[bestProductMatchIndex(products, q)]);
  }

  function selectProduct(product: ProductSearchResult) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    requestSeq.current++;
    closeResults();
    if (onSelect(product) === false) {
      setQuery('');
      setResults([]);
      setResultsQuery('');
      return;
    }
    setQuery(product.itemNumber);
    setTimeout(focusNext, 0);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // Tab / Enter with a typed-but-unpicked product: pick it, so items can
    // be added without touching the dropdown.
    const awaitingPick = !itemNumber && query.trim().length >= 2;
    if (
      awaitingPick &&
      ((e.key === 'Tab' && !e.shiftKey) || e.key === 'Enter')
    ) {
      e.preventDefault();
      void acceptSearch();
      return;
    }

    if (!isOpen || results.length === 0) {
      // Enter with no dropdown moves on to the next field
      if (e.key === 'Enter') {
        e.preventDefault();
        focusNext();
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev < results.length - 1 ? prev + 1 : 0,
        );
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : results.length - 1,
        );
        break;
      case 'Enter':
        e.preventDefault();
        if (highlightedIndex >= 0 && highlightedIndex < results.length) {
          selectProduct(results[highlightedIndex]);
        }
        break;
      case 'Escape':
        e.preventDefault();
        closeResults();
        inputRef.current?.focus();
        break;
      case 'Tab':
        // Close dropdown and let Tab proceed naturally
        closeResults();
        break;
    }
  }

  function closeResults() {
    setIsOpen(false);
    setHighlightedIndex(-1);
  }

  return (
    <Popover
      open={isOpen && results.length > 0}
      // A click or focus outside the box and its results closes them.
      onOpenChange={(open) => !open && closeResults()}>
      <PopoverAnchor asChild>
        <Input
          ref={inputRef}
          placeholder="Search product..."
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (results.length > 0 && !itemNumber) {
              setIsOpen(true);
              setHighlightedIndex(0);
            }
          }}
          className="h-8 text-sm"
          role="combobox"
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-autocomplete="list"
        />
      </PopoverAnchor>
      {/* The results float over the page, so a box the line scrolls in
          (see LineItemsScrollArea) doesn't cut them off. Typing stays in the
          product box. */}
      <PopoverContent
        ref={setResultsList}
        role="listbox"
        align="start"
        hideWhenDetached
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => {
          if (e.target === inputRef.current) {
            e.preventDefault();
          }
        }}
        className="relative max-h-64 w-87.5 gap-0 overflow-y-auto p-0">
        {results.map((p, index) => (
          <button
            key={p.itemNumber}
            type="button"
            role="option"
            aria-selected={index === highlightedIndex}
            className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs first:rounded-t-lg last:rounded-b-lg ${
              index === highlightedIndex ? 'bg-accent' : 'hover:bg-accent'
            }`}
            onClick={() => selectProduct(p)}
            onMouseEnter={() => setHighlightedIndex(index)}
            tabIndex={-1}>
            <div>
              <div className="font-medium">{p.itemNumber}</div>
              <div className="text-muted-foreground max-w-62.5 truncate">
                {p.description}
              </div>
            </div>
            <div className="ml-2 text-right whitespace-nowrap">
              <div className="text-muted-foreground">
                ${Number(p.casePrice).toFixed(2)}
              </div>
              <div
                className={
                  p.qtyAvailable > 0
                    ? 'text-muted-foreground'
                    : 'text-destructive'
                }>
                {p.qtyAvailable} avail
              </div>
            </div>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
