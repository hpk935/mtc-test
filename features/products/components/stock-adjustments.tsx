'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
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
import { Textarea } from '@/components/ui/textarea';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { BUSINESS_TIME_ZONE } from '@/lib/dates';
import { adjustStock } from '../actions';
import type { StockAdjustment } from '../queries';

const whenFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: BUSINESS_TIME_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** "+12", "−12". */
function signed(change: number) {
  return change > 0
    ? `+${change.toLocaleString()}`
    : `−${Math.abs(change).toLocaleString()}`;
}

interface StockAdjustmentsProps {
  productId: number;
  qtyInStock: number;
  qtyCommitted: number;
  /** Newest first. */
  adjustments: StockAdjustment[];
  /** Admins can set the stock by hand. */
  canAdjust: boolean;
}

/**
 * A product's manual stock changes, and (for admins) a way to make one,
 * folded away until opened. It sits inside the product form, so its buttons
 * never submit that form.
 */
export function StockAdjustments({
  productId,
  qtyInStock,
  qtyCommitted,
  adjustments,
  canAdjust,
}: StockAdjustmentsProps) {
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <Collapsible className="rounded-md border">
      <CollapsibleTrigger className="group hover:bg-muted/50 flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm font-medium">
        <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" />
        Stock Adjustments
        <span className="text-muted-foreground font-normal">
          ({adjustments.length})
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="@container space-y-3 border-t px-3 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground text-sm">
            Qty In Stock set by hand, for counts and corrections no purchase
            order or invoice covers.
          </p>
          {canAdjust && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDialogOpen(true)}>
              Adjust Stock
            </Button>
          )}
        </div>

        {adjustments.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No manual changes yet.
          </p>
        ) : (
          <>
            {/* A stacked list where the box is narrow (phones, and tablets
                with the sidebar open); a table where there's room. */}
            <ul className="divide-y @xl:hidden">
              {adjustments.map((a) => (
                <li key={a.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                  <p className="text-sm font-medium">
                    {a.previousQty.toLocaleString()} →{' '}
                    {a.newQty.toLocaleString()}{' '}
                    <span className="text-muted-foreground font-normal">
                      ({signed(a.newQty - a.previousQty)})
                    </span>
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {whenFormat.format(a.createdAt)} · {a.adjustedBy ?? '—'}
                  </p>
                  <p className="text-sm break-words">{a.reason}</p>
                </li>
              ))}
            </ul>
            <Table containerClassName="hidden @xl:block">
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead className="text-right">Qty In Stock</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {adjustments.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="whitespace-nowrap">
                      {whenFormat.format(a.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {a.adjustedBy ?? '—'}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {a.previousQty.toLocaleString()} →{' '}
                      {a.newQty.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      {signed(a.newQty - a.previousQty)}
                    </TableCell>
                    <TableCell className="min-w-48 whitespace-normal">
                      {a.reason}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </CollapsibleContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          {/* Mounted only while open, so each opening starts fresh. */}
          {dialogOpen && (
            <AdjustStockForm
              productId={productId}
              qtyInStock={qtyInStock}
              qtyCommitted={qtyCommitted}
              onClose={() => setDialogOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Collapsible>
  );
}

function AdjustStockForm({
  productId,
  qtyInStock,
  qtyCommitted,
  onClose,
}: {
  productId: number;
  qtyInStock: number;
  qtyCommitted: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [newQty, setNewQty] = useState('');
  const [reason, setReason] = useState('');

  const counted = /^\d+$/.test(newQty.trim()) ? Number(newQty) : null;
  const changes = counted !== null && counted !== qtyInStock;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await adjustStock(productId, {
        qtyInStock: newQty,
        reason,
      });
      if (result.success) {
        toast.success(
          `Qty In Stock changed from ${result.data.previousQty.toLocaleString()} to ${result.data.newQty.toLocaleString()}.`,
        );
        onClose();
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>Adjust Stock</DialogTitle>
        <DialogDescription>
          Set Qty In Stock to what is actually on hand. Purchase order receipts
          and invoices keep changing it as usual afterwards.
        </DialogDescription>
      </DialogHeader>

      <div className="mt-4 space-y-4">
        <p className="text-sm">
          Now <span className="font-medium">{qtyInStock.toLocaleString()}</span>{' '}
          in stock, {qtyCommitted.toLocaleString()} committed to sales orders.
        </p>
        <div className="space-y-2">
          <Label htmlFor="adjustQtyInStock">New Qty In Stock</Label>
          <Input
            id="adjustQtyInStock"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            required
            autoFocus
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
          />
          {changes && (
            <p className="text-muted-foreground text-sm">
              {signed(counted - qtyInStock)}, leaving{' '}
              {(counted - qtyCommitted).toLocaleString()} available.
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="adjustReason">Reason</Label>
          <Textarea
            id="adjustReason"
            placeholder="e.g. Physical count, 12 damaged in the warehouse"
            required
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </div>

      <DialogFooter className="mt-6">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={isPending}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isPending || !changes || !reason.trim()}>
          {isPending ? 'Saving...' : 'Save Adjustment'}
        </Button>
      </DialogFooter>
    </form>
  );
}
