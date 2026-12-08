'use client';

import { useId, useRef, useState } from 'react';
import { CheckIcon, ChevronDownIcon, SearchIcon } from 'lucide-react';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { ReferenceCodeOption } from '../types';

/** Options matching `query`: codes starting with it first, then any match. */
function matchOptions(options: ReferenceCodeOption[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return options;
  const starts = options.filter((o) => o.code.toLowerCase().startsWith(q));
  const others = options.filter(
    (o) =>
      !o.code.toLowerCase().startsWith(q) && o.label.toLowerCase().includes(q),
  );
  return [...starts, ...others];
}

/** Scrolls only the list (never the page) so the option shows. */
function scrollOptionIntoView(list: HTMLElement | null, index: number) {
  const option = list?.querySelector<HTMLElement>(`[data-index="${index}"]`);
  if (!list || !option) return;
  const top = option.offsetTop;
  const bottom = top + option.offsetHeight;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) {
    list.scrollTop = bottom - list.clientHeight;
  }
}

// React key for the "none" choice, whose code is blank.
const NONE_KEY = '__none__';

interface ReferenceCodeComboboxProps {
  id: string;
  label: React.ReactNode;
  placeholder: string;
  /** Shown in the search box at the top of the list. */
  searchPlaceholder: string;
  options: ReferenceCodeOption[];
  value: string;
  onValueChange: (code: string) => void;
  /** Set when the value is submitted through FormData. */
  name?: string;
  /** Offer a choice that clears the value, for optional fields. */
  noneLabel?: string;
}

/**
 * ReferenceCodeSelect for long lists: the dropdown opens with a search box,
 * and typing narrows the codes. Arrow keys move, Enter picks, Escape or Tab
 * closes. Arrows or typing on the closed box open it.
 */
export function ReferenceCodeCombobox({
  id,
  label,
  placeholder,
  searchPlaceholder,
  options,
  value,
  onValueChange,
  name,
  noneLabel,
}: ReferenceCodeComboboxProps) {
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(0);

  const choices = noneLabel
    ? [{ code: '', label: noneLabel }, ...options]
    : options;
  const items = query.trim() ? matchOptions(options, query) : choices;
  const selected = options.find((o) => o.code === value);

  /** Opens on the current choice, or on what was typed into the closed box. */
  function openList(typed = '') {
    const index = typed
      ? 0
      : Math.max(
          0,
          choices.findIndex((o) => o.code === value),
        );
    setQuery(typed);
    setHighlighted(index);
    setOpen(true);
    // The list only exists a frame after opening.
    requestAnimationFrame(() => scrollOptionIntoView(listRef.current, index));
  }

  /** Moves the highlight from the keyboard, keeping it in view. */
  function highlight(index: number) {
    const next = Math.max(0, Math.min(items.length - 1, index));
    setHighlighted(next);
    scrollOptionIntoView(listRef.current, next);
  }

  function choose(code: string) {
    onValueChange(code);
    setOpen(false);
  }

  // Like a native select: arrows or typing on the closed box open the list.
  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openList();
    } else if (
      e.key.length === 1 &&
      e.key !== ' ' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      openList(e.key);
    }
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      highlight(highlighted + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlight(highlighted - 1);
    } else if (e.key === 'Enter') {
      // Never submit the surrounding form from the search box.
      e.preventDefault();
      const item = items[highlighted];
      if (item) choose(item.code);
    } else if (e.key === 'Tab') {
      // Focus is held in the open list, so Tab closes it instead.
      e.preventDefault();
      setOpen(false);
    }
  }

  const activeId =
    items[highlighted] !== undefined ? `${listId}-${highlighted}` : undefined;

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {name && <input type="hidden" name={name} value={value} />}
      {/* Modal, so the list scrolls when it opens inside a dialog. */}
      <Popover
        open={open}
        onOpenChange={(next) => (next ? openList() : setOpen(false))}
        modal>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            onKeyDown={handleTriggerKeyDown}
            className="border-input focus-visible:border-ring focus-visible:ring-ring/50 dark:bg-input/30 dark:hover:bg-input/50 flex h-8 w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg border bg-transparent py-2 pr-2 pl-2.5 text-left text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-3">
            <span className={cn('truncate', !value && 'text-muted-foreground')}>
              {selected?.label ?? (value || placeholder)}
            </span>
            <ChevronDownIcon className="text-muted-foreground size-4 shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) min-w-56 gap-0 p-0"
          onOpenAutoFocus={(e) => {
            // Focus the search box rather than the first focusable thing.
            e.preventDefault();
            (e.currentTarget as HTMLElement)
              .querySelector<HTMLInputElement>('input')
              ?.focus();
          }}>
          <div className="flex items-center gap-2 border-b px-2.5">
            <SearchIcon className="text-muted-foreground size-4 shrink-0" />
            <input
              role="searchbox"
              aria-label={searchPlaceholder}
              aria-controls={listId}
              aria-activedescendant={activeId}
              placeholder={searchPlaceholder}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlighted(0);
                if (listRef.current) listRef.current.scrollTop = 0;
              }}
              onKeyDown={handleSearchKeyDown}
              className="placeholder:text-muted-foreground h-9 w-full bg-transparent text-sm outline-none"
            />
          </div>
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            className="relative max-h-64 overflow-y-auto p-1">
            {items.length === 0 ? (
              <p className="text-muted-foreground px-2 py-6 text-center text-sm">
                Nothing matches {query.trim()}.
              </p>
            ) : (
              items.map((item, index) => {
                const isSelected = item.code === value;
                return (
                  <div
                    key={item.code || NONE_KEY}
                    id={`${listId}-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={isSelected}
                    onMouseMove={() => setHighlighted(index)}
                    onClick={() => choose(item.code)}
                    className={cn(
                      'relative flex cursor-pointer items-center rounded-md py-1.5 pr-8 pl-2 text-sm select-none',
                      index === highlighted &&
                        'bg-accent text-accent-foreground',
                      item.code === '' && 'text-muted-foreground',
                    )}>
                    <span className="truncate">{item.label}</span>
                    {isSelected && (
                      <CheckIcon className="absolute right-2 size-4" />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
