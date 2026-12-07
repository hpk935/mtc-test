'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { DollarSign } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { todayIso } from '@/lib/dates';
import { roundCents } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { applyPayment } from '../actions';
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from '../constants';

function formatCurrency(value: string): string {
  return `$${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

interface ApplyPaymentProps {
  invoiceNumber: string;
  totalAmount: string;
  balanceDue: string;
}

export function ApplyPaymentDialog(props: ApplyPaymentProps) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <DollarSign className="mr-1.5 size-3.5" />
          Apply Payment
        </Button>
      </DialogTrigger>
      <DialogContent>
        {/* Mounted only while open, so each opening starts a fresh form. */}
        <ApplyPaymentForm
          {...props}
          onDone={() => setOpen(false)}
          onCancel={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

export function ApplyPaymentForm({
  invoiceNumber,
  totalAmount,
  balanceDue,
  onDone,
  onCancel,
}: ApplyPaymentProps & { onDone: () => void; onCancel: () => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => todayIso());
  // Nothing preselected: a guessed default would be saved unnoticed.
  const [method, setMethod] = useState('');
  const [ref, setRef] = useState('');

  // Paying more than the balance is allowed; the excess becomes credit.
  const excess = roundCents((Number(amount) || 0) - Number(balanceDue));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await applyPayment(
        invoiceNumber,
        amount,
        date,
        method,
        ref || undefined,
      );
      if (result.success) {
        toast.success('Payment applied successfully.');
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
        <DialogTitle>Apply Payment</DialogTitle>
        <DialogDescription>
          Invoice {invoiceNumber} &middot; Total {formatCurrency(totalAmount)}{' '}
          &middot; Balance {formatCurrency(balanceDue)}
        </DialogDescription>
      </DialogHeader>

      <div className="mt-4 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="payment-amount">Payment Amount</Label>
          <Input
            id="payment-amount"
            type="number"
            step="0.01"
            min="0.01"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          {excess > 0 && (
            <p
              role="alert"
              className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
              {formatCurrency(String(excess))} over the balance will be
              recorded as customer credit, which can be applied to another of
              their invoices.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="payment-date">Payment Date</Label>
          <DatePicker
            id="payment-date"
            value={date}
            onChange={setDate}
            modal
            aria-label="Payment Date"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="payment-method">Payment Method</Label>
          {/* Left uncontrolled so it starts with no value: its hidden native
              select then sits on an empty option and `required` blocks the
              submit. Given value="", it would fall back to the first method. */}
          <Select onValueChange={setMethod} required>
            <SelectTrigger id="payment-method" className="w-full">
              <SelectValue placeholder="Select a method" />
            </SelectTrigger>
            <SelectContent>
              {PAYMENT_METHODS.map((m) => (
                <SelectItem key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="payment-ref">
            Reference{' '}
            <span className="text-muted-foreground font-normal">
              (optional)
            </span>
          </Label>
          <Input
            id="payment-ref"
            type="text"
            placeholder="Check #, transaction ID..."
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            maxLength={50}
          />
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
          {isPending ? 'Applying...' : 'Apply Payment'}
        </Button>
      </DialogFooter>
    </form>
  );
}
