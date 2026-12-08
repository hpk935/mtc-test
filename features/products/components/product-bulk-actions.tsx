'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { bulkUpdateProducts } from '../actions';
import type { BulkUpdateChange, BulkUpdateTarget } from '../validation';

/** "1 product", "271 products". */
function productsLabel(count: number) {
  return count === 1 ? '1 product' : `${count.toLocaleString()} products`;
}

// Each bulk edit: its button, confirmation and saved message, and the change
// it makes. Only changing the product type asks for a value.
const BULK_EDITS = {
  discontinue: {
    label: 'Mark Discontinued',
    question: (products: string) => `Mark ${products} discontinued?`,
    change: (): BulkUpdateChange => ({ isDiscontinued: true }),
    saved: (products: string) => `Marked ${products} discontinued.`,
    destructive: true,
  },
  activate: {
    label: 'Mark Active',
    question: (products: string) => `Mark ${products} active?`,
    change: (): BulkUpdateChange => ({ isDiscontinued: false }),
    saved: (products: string) => `Marked ${products} active.`,
    destructive: false,
  },
  productType: {
    label: 'Change Product Type',
    question: (products: string) => `Give ${products} a new product type.`,
    change: (productType: string): BulkUpdateChange => ({ productType }),
    saved: (products: string, productType: string) =>
      `Changed ${products} to product type ${productType}.`,
    destructive: false,
  },
};

type BulkEdit = keyof typeof BULK_EDITS;

interface ProductBulkActionsProps {
  target: BulkUpdateTarget;
  /** How many products `target` covers, for the confirmation. */
  count: number;
  /** Product types in use, suggested when changing the type. */
  productTypes: string[];
  /** Called once the change is saved. */
  onDone: () => void;
}

/** The bulk edits offered for the products ticked on the products list. */
export function ProductBulkActions(props: ProductBulkActionsProps) {
  const [edit, setEdit] = useState<BulkEdit | null>(null);

  return (
    <>
      {(Object.keys(BULK_EDITS) as BulkEdit[]).map((key) => (
        <Button
          key={key}
          size="sm"
          variant="outline"
          onClick={() => setEdit(key)}>
          {BULK_EDITS[key].label}
        </Button>
      ))}
      <Dialog
        open={edit !== null}
        onOpenChange={(open) => !open && setEdit(null)}>
        <DialogContent className="sm:max-w-md">
          {/* Mounted only while open, so each opening starts fresh. */}
          {edit && (
            <BulkEditForm
              {...props}
              edit={edit}
              onDone={() => {
                setEdit(null);
                props.onDone();
              }}
              onCancel={() => setEdit(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function BulkEditForm({
  edit,
  target,
  count,
  productTypes,
  onDone,
  onCancel,
}: ProductBulkActionsProps & { edit: BulkEdit; onCancel: () => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [productType, setProductType] = useState('');
  const bulkEdit = BULK_EDITS[edit];
  const asksForType = edit === 'productType';

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const newType = productType.trim();
    startTransition(async () => {
      const result = await bulkUpdateProducts(target, bulkEdit.change(newType));
      if (result.success) {
        toast.success(
          bulkEdit.saved(productsLabel(result.data.updated), newType),
        );
        onDone();
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>{bulkEdit.label}</DialogTitle>
        <DialogDescription>
          {bulkEdit.question(productsLabel(count))}
        </DialogDescription>
      </DialogHeader>

      {asksForType && (
        <div className="mt-4 space-y-2">
          <Label htmlFor="bulkProductType">New Product Type</Label>
          <Input
            id="bulkProductType"
            list="bulkProductTypes"
            placeholder="e.g. A01"
            value={productType}
            onChange={(e) => setProductType(e.target.value)}
            maxLength={10}
            required
            autoFocus
          />
          <datalist id="bulkProductTypes">
            {productTypes.map((type) => (
              <option key={type} value={type} />
            ))}
          </datalist>
        </div>
      )}

      <DialogFooter className="mt-6">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant={bulkEdit.destructive ? 'destructive' : 'default'}
          disabled={isPending || (asksForType && !productType.trim())}>
          {isPending ? 'Saving...' : bulkEdit.label}
        </Button>
      </DialogFooter>
    </form>
  );
}
