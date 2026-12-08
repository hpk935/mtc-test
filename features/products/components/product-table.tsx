'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ClickableRow } from '@/components/data/clickable-row';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type { ProductListItem } from '@/features/products/queries';
import {
  canSelectAllMatching,
  type ProductFilter,
} from '@/features/products/product-filter';
import type { BulkUpdateTarget } from '@/features/products/validation';
import type { ReferenceCodeOption } from '@/features/reference-codes/types';
import { ProductBulkActions } from './product-bulk-actions';

function formatCurrency(value: string): string {
  return `$${Number(value).toFixed(2)}`;
}

interface ProductTableProps {
  /** The page of products shown. */
  products: ProductListItem[];
  /** How many products match `filter` across every page. */
  totalCount: number;
  /** What the list is narrowed to; "select all matching" edits all of it. */
  filter: ProductFilter;
  /** Admins can tick products and edit them in bulk. */
  canBulkEdit: boolean;
  /** Active product types, offered when changing the type in bulk. */
  productTypeOptions: ReferenceCodeOption[];
}

export function ProductTable({
  products,
  totalCount,
  filter,
  canBulkEdit,
  productTypeOptions,
}: ProductTableProps) {
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set());
  // Every product matching the filter, on this page and the others.
  const [allMatching, setAllMatching] = useState(false);

  if (products.length === 0) {
    return (
      <div className="text-muted-foreground flex items-center justify-center py-12 text-sm">
        No products found.
      </div>
    );
  }

  const pageIds = products.map((p) => p.productId);
  const isTicked = (productId: number) => allMatching || ticked.has(productId);
  const wholePageTicked = pageIds.every(isTicked);
  const someTicked = allMatching || ticked.size > 0;
  const morePages = totalCount > products.length;

  function clearSelection() {
    setTicked(new Set());
    setAllMatching(false);
  }

  function toggleProduct(productId: number, checked: boolean) {
    // Unticking one product while all matching are selected leaves the rest
    // of this page ticked.
    const next = new Set(allMatching ? pageIds : ticked);
    if (checked) next.add(productId);
    else next.delete(productId);
    setAllMatching(false);
    setTicked(next);
  }

  function togglePage(checked: boolean) {
    setAllMatching(false);
    setTicked(checked ? new Set(pageIds) : new Set());
  }

  const target: BulkUpdateTarget = allMatching
    ? { filter }
    : { productIds: [...ticked] };
  const count = allMatching ? totalCount : ticked.size;

  return (
    <>
      {canBulkEdit && someTicked && (
        <div className="bg-muted/50 flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2 text-sm">
          <span className="font-medium">
            {allMatching
              ? `All ${totalCount.toLocaleString()} matching products selected`
              : `${ticked.size.toLocaleString()} selected`}
          </span>
          {wholePageTicked &&
            morePages &&
            !allMatching &&
            (canSelectAllMatching(filter) ? (
              <button
                type="button"
                className="text-primary cursor-pointer underline-offset-4 hover:underline"
                onClick={() => setAllMatching(true)}>
                Select all {totalCount.toLocaleString()} matching products
              </button>
            ) : (
              <span className="text-muted-foreground">
                Search or pick a product type to select beyond this page.
              </span>
            ))}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <ProductBulkActions
              target={target}
              count={count}
              productTypeOptions={productTypeOptions}
              onDone={clearSelection}
            />
            <Button size="sm" variant="ghost" onClick={clearSelection}>
              Clear
            </Button>
          </div>
        </div>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            {canBulkEdit && (
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Select all products on this page"
                  // No 'indeterminate': the checkbox draws it as a tick.
                  checked={wholePageTicked}
                  onCheckedChange={(checked) => togglePage(checked === true)}
                />
              </TableHead>
            )}
            <TableHead>
              <span className="sm:hidden">Type</span>
              <span className="hidden sm:inline">Product Type</span>
            </TableHead>
            <TableHead>Item Number</TableHead>
            <TableHead>Description</TableHead>
            <TableHead className="text-right">Case Price</TableHead>
            <TableHead className="text-right">In Stock</TableHead>
            <TableHead className="text-right">Available</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {products.map((product) => (
            <ClickableRow
              key={product.productId}
              href={`/products/${product.productId}`}
              data-state={isTicked(product.productId) ? 'selected' : undefined}>
              {canBulkEdit && (
                <TableCell data-no-row-click>
                  <Checkbox
                    aria-label={`Select ${product.itemNumber}`}
                    checked={isTicked(product.productId)}
                    onCheckedChange={(checked) =>
                      toggleProduct(product.productId, checked === true)
                    }
                  />
                </TableCell>
              )}
              <TableCell>{product.productType}</TableCell>
              <TableCell className="font-medium">
                <Link href={`/products/${product.productId}`}>
                  {product.itemNumber}
                </Link>
              </TableCell>
              <TableCell className="max-w-75 truncate">
                {product.description}
              </TableCell>
              <TableCell className="text-right">
                {formatCurrency(product.casePrice)}
              </TableCell>
              <TableCell className="text-right">
                {product.qtyInStock.toLocaleString()}
              </TableCell>
              <TableCell className="text-right">
                {product.qtyAvailable.toLocaleString()}
              </TableCell>
              <TableCell>
                {product.isDiscontinued ? (
                  <Badge variant="destructive">Discontinued</Badge>
                ) : (
                  <Badge variant="default">Active</Badge>
                )}
              </TableCell>
            </ClickableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}
