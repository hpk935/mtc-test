'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Banknote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { todayIso } from '@/lib/dates';
import { formatCurrency, formatDate, roundCents } from '@/lib/utils';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { receivePayment } from '../actions';
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from '../constants';
import { allocateOldestFirst, checkPaymentSplit } from '../receive-payment';
import type { OpenInvoiceItem } from '../queries';

interface ReceivePaymentProps {
  customerNumber: string;
  customerName: string | null;
  /** Oldest first: the order the payment is applied in. */
  openInvoices: OpenInvoiceItem[];
}

/** One payment (say, a check) spread across several of a customer's invoices. */
export function ReceivePaymentDialog({
  triggerLabel = 'Receive Payment',
  ...props
}: ReceivePaymentProps & { triggerLabel?: string }) {
  const [open, setOpen] = useState(false);

  if (props.openInvoices.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Banknote className="mr-1.5 size-3.5" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        {/* Mounted only while open, so each opening starts a fresh form. */}
        <ReceivePaymentForm
          {...props}
          onDone={() => setOpen(false)}
          onCancel={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

export function ReceivePaymentForm({
  customerNumber,
  customerName,
  openInvoices,
  onDone,
  onCancel,
}: ReceivePaymentProps & { onDone: () => void; onCancel: () => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [total, setTotal] = useState('');
  // What goes on each invoice, by invoice number, as typed.
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [date, setDate] = useState(() => todayIso());
  // Nothing preselected: a guessed default would be saved unnoticed.
  const [method, setMethod] = useState('');
  const [ref, setRef] = useState('');

  // A new payment amount is spread again, oldest first; editing one
  // invoice's amount afterwards leaves the payment amount alone.
  function changeTotal(value: string) {
    setTotal(value);
    const split = allocateOldestFirst(
      Number(value),
      openInvoices.map((inv) => Number(inv.balanceDue)),
    );
    setAmounts(
      Object.fromEntries(
        openInvoices.map((inv, i) => [
          inv.invoiceNumber,
          split[i] > 0 ? split[i].toFixed(2) : '',
        ]),
      ),
    );
  }

  function changeAmount(invoiceNumber: string, value: string) {
    setAmounts((prev) => ({ ...prev, [invoiceNumber]: value }));
  }

  const paymentAmount = roundCents(Number(total) || 0);
  const lineAmounts = openInvoices.map((inv) =>
    roundCents(Number(amounts[inv.invoiceNumber]) || 0),
  );
  const { applied, unapplied, creditInvoice, errors } = checkPaymentSplit(
    paymentAmount,
    openInvoices,
    lineAmounts,
  );
  const canSubmit = paymentAmount > 0 && applied > 0 && errors.length === 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    const lines = openInvoices
      .map((inv, i) => ({
        invoiceNumber: inv.invoiceNumber,
        amount: lineAmounts[i].toFixed(2),
      }))
      .filter((l) => Number(l.amount) > 0);
    startTransition(async () => {
      const result = await receivePayment({
        customerNumber,
        paymentAmount: total,
        paymentDate: date,
        paymentMethod: method,
        paymentRef: ref || undefined,
        lines,
      });
      if (result.success) {
        toast.success(
          lines.length === 1
            ? 'Payment applied to 1 invoice.'
            : `Payment applied to ${lines.length} invoices.`,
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
        <DialogTitle>Receive Payment</DialogTitle>
        <DialogDescription>
          {customerName ?? 'Customer'} &middot; Customer {customerNumber}. One
          payment, applied to the oldest invoices first. Change any
          invoice&apos;s amount as needed.
        </DialogDescription>
      </DialogHeader>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="receive-amount">Payment Amount</Label>
          <Input
            id="receive-amount"
            type="number"
            step="0.01"
            min="0.01"
            placeholder="0.00"
            value={total}
            onChange={(e) => changeTotal(e.target.value)}
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="receive-date">Payment Date</Label>
          <DatePicker
            id="receive-date"
            value={date}
            onChange={setDate}
            modal
            aria-label="Payment Date"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="receive-method">Payment Method</Label>
          {/* Left uncontrolled so it starts with no value: its hidden native
              select then sits on an empty option and `required` blocks the
              submit. Given value="", it would fall back to the first method. */}
          <Select onValueChange={setMethod} required>
            <SelectTrigger id="receive-method" className="w-full">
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
          <Label htmlFor="receive-ref">
            Reference{' '}
            <span className="text-muted-foreground font-normal">
              (optional)
            </span>
          </Label>
          <Input
            id="receive-ref"
            type="text"
            placeholder="Check #, transaction ID..."
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            maxLength={50}
          />
        </div>
      </div>

      <div className="mt-4 max-h-72 overflow-y-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice #</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Balance Due</TableHead>
              <TableHead className="w-36 text-right">Apply</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {openInvoices.map((inv) => (
              <TableRow key={inv.invoiceNumber}>
                <TableCell className="font-medium">
                  {inv.invoiceNumber}
                </TableCell>
                <TableCell>{formatDate(inv.invoiceDate)}</TableCell>
                <TableCell className="text-right">
                  {formatCurrency(Number(inv.balanceDue))}
                </TableCell>
                <TableCell className="text-right">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max={inv.balanceDue}
                    placeholder="0.00"
                    className="h-8 text-right"
                    aria-label={`Amount for invoice ${inv.invoiceNumber}`}
                    value={amounts[inv.invoiceNumber] ?? ''}
                    onChange={(e) =>
                      changeAmount(inv.invoiceNumber, e.target.value)
                    }
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="mt-3 space-y-2 text-sm">
        <p className="text-right">
          <span className="text-muted-foreground">Applied</span>{' '}
          <span className="font-medium">{formatCurrency(applied)}</span>
          <span className="text-muted-foreground">
            {' '}
            &middot; Unapplied
          </span>{' '}
          <span className="font-medium">
            {formatCurrency(Math.max(0, unapplied))}
          </span>
        </p>
        {creditInvoice && (
          <p
            role="alert"
            className="rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
            {formatCurrency(unapplied)} left over will be recorded as customer
            credit on invoice {creditInvoice}, which can be applied to another
            of their invoices.
          </p>
        )}
        {errors.map((error) => (
          <p key={error} role="alert" className="text-destructive">
            {error}
          </p>
        ))}
      </div>

      <DialogFooter className="mt-6">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={isPending || !canSubmit}>
          {isPending ? 'Applying...' : 'Apply Payment'}
        </Button>
      </DialogFooter>
    </form>
  );
}
