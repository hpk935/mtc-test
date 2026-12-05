'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatCurrency, roundCents } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { applyCredit } from '../actions';

interface ApplyCreditProps {
  invoiceNumber: string;
  balanceDue: string;
  /** The customer's credit from overpaid invoices. */
  availableCredit: number;
}

/** The most credit this invoice can take: what's owed, up to what's available. */
function maxCreditFor(balanceDue: string, availableCredit: number): number {
  return roundCents(Math.max(0, Math.min(availableCredit, Number(balanceDue))));
}

/** Pays down an invoice with the customer's credit. */
export function ApplyCreditDialog(props: ApplyCreditProps) {
  const [open, setOpen] = useState(false);

  if (maxCreditFor(props.balanceDue, props.availableCredit) <= 0) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Wallet className="mr-1.5 size-3.5" />
          Apply Credit
        </Button>
      </DialogTrigger>
      <DialogContent>
        {/* Remounted on each open, so it starts from the current amounts. */}
        <ApplyCreditForm
          {...props}
          onDone={() => setOpen(false)}
          onCancel={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

export function ApplyCreditForm({
  invoiceNumber,
  balanceDue,
  availableCredit,
  onDone,
  onCancel,
}: ApplyCreditProps & { onDone: () => void; onCancel: () => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const maxCredit = maxCreditFor(balanceDue, availableCredit);
  const [amount, setAmount] = useState(() => maxCredit.toFixed(2));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await applyCredit(invoiceNumber, amount);
      if (result.success) {
        toast.success('Credit applied.');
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
        <DialogTitle>Apply Credit</DialogTitle>
        <DialogDescription>
          Invoice {invoiceNumber} &middot; Balance{' '}
          {formatCurrency(Number(balanceDue))} &middot; Customer credit{' '}
          {formatCurrency(availableCredit)} available
        </DialogDescription>
      </DialogHeader>

      <div className="mt-4 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="credit-amount">Credit Amount</Label>
          <Input
            id="credit-amount"
            type="number"
            step="0.01"
            min="0.01"
            max={maxCredit.toFixed(2)}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <p className="text-muted-foreground text-xs">
            Taken from the customer&apos;s overpaid invoices, oldest first, and
            dated today.
          </p>
        </div>
      </div>

      <DialogFooter className="mt-6">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Applying...' : 'Apply Credit'}
        </Button>
      </DialogFooter>
    </form>
  );
}
