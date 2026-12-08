'use client';

import { Plus, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** Types containing `query`, those starting with it first. */
function matchTypes(productTypes: string[], query: string) {
  if (!query) return productTypes;
  const starts = productTypes.filter((t) => t.startsWith(query));
  const contains = productTypes.filter(
    (t) => !t.startsWith(query) && t.includes(query),
  );
  return [...starts, ...contains];
}

interface ProductTypePickerProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Product types in use, offered to pick from. */
  productTypes: string[];
}

/**
 * Type a product type or pick one already in use. Typing narrows the types
 * offered; a type no product uses yet is called out as new. Types are
 * uppercase codes, so what's typed is uppercased.
 */
export function ProductTypePicker({
  id,
  value,
  onChange,
  productTypes,
}: ProductTypePickerProps) {
  const query = value.trim();
  const matches = matchTypes(productTypes, query);
  const isNew = query !== '' && !productTypes.includes(query);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          id={id}
          className="pl-9 uppercase placeholder:normal-case"
          placeholder="Type a product type or pick one below"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          maxLength={10}
          autoComplete="off"
          required
          autoFocus
        />
      </div>

      <div
        role="group"
        aria-label="Product types in use"
        className="h-44 overflow-y-auto rounded-lg border p-1.5">
        {matches.length > 0 ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-1">
            {matches.map((type) => {
              const picked = type === query;
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={picked}
                  onClick={() => onChange(type)}
                  className={cn(
                    'focus-visible:ring-ring/50 cursor-pointer rounded-md px-2 py-1.5 text-xs font-medium tabular-nums transition-colors outline-none focus-visible:ring-3',
                    picked
                      ? 'bg-primary text-primary-foreground'
                      : 'hover:bg-muted',
                  )}>
                  {type}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-muted-foreground flex h-full items-center justify-center text-sm">
            No product type in use matches {query}.
          </p>
        )}
      </div>

      {isNew && (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Plus className="size-3.5" />
          {query} is a new product type: no products use it yet.
        </p>
      )}
    </div>
  );
}
