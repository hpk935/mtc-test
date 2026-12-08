import { Fragment } from 'react';
import Link from 'next/link';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PAYMENT_METHOD_LABEL } from '@/features/invoices/constants';
import { formatCurrency, formatDate } from '@/lib/utils';
import type {
  PaymentMethodTotals,
  PaymentReceipt,
  PaymentReceiptDay,
} from '@/features/reports/sales/queries';

const COLUMN_COUNT = 7;

const METHOD_ORDER = [
  'cash',
  'check',
  'credit_card',
  'wire',
  'other',
  'unrecorded',
] as const;

/**
 * Money received per method, as the old register listed it: Cash, Check and
 * Credit Card always; Wire, Other and payments with no method recorded only
 * when there are any.
 */
export function paymentMethodTotalEntries(
  byMethod: PaymentMethodTotals,
): { key: keyof PaymentMethodTotals; label: string; amount: number }[] {
  return METHOD_ORDER.filter(
    (key) =>
      key === 'cash' ||
      key === 'check' ||
      key === 'credit_card' ||
      byMethod[key] !== 0,
  ).map((key) => ({
    key,
    label: key === 'unrecorded' ? 'Not recorded' : PAYMENT_METHOD_LABEL[key],
    amount: byMethod[key],
  }));
}

export function PaymentReceiptsTable({
  days,
  linkInvoices = true,
}: {
  days: PaymentReceiptDay[];
  linkInvoices?: boolean;
}) {
  if (days.length === 0) {
    return (
      <div className="text-muted-foreground flex items-center justify-center py-12 text-sm">
        No payments received in the selected period.
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Customer</TableHead>
          <TableHead>Paid By</TableHead>
          <TableHead>Check / Ref #</TableHead>
          <TableHead>Invoice #</TableHead>
          <TableHead className="text-right">Invoice Amount</TableHead>
          <TableHead className="text-right">Amount Paid</TableHead>
          <TableHead className="text-right">Receipt Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {days.map((day) => (
          <Fragment key={day.date}>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableCell
                colSpan={COLUMN_COUNT}
                className="py-2 text-sm font-semibold">
                Receipt date: {formatDate(day.date)}
              </TableCell>
            </TableRow>
            {day.receipts.map((receipt, i) => (
              <ReceiptRows
                key={i}
                receipt={receipt}
                linkInvoices={linkInvoices}
              />
            ))}
            <TableRow className="border-t-2">
              <TableCell colSpan={COLUMN_COUNT - 1} className="text-xs">
                <span className="font-semibold">Daily total</span>
                <span className="text-muted-foreground">
                  {paymentMethodTotalEntries(day.byMethod).map((m) => (
                    <span key={m.key} className="ml-4 whitespace-nowrap">
                      {m.label}:{' '}
                      <span className="text-foreground tabular-nums">
                        {formatCurrency(m.amount)}
                      </span>
                    </span>
                  ))}
                </span>
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">
                {formatCurrency(day.total)}
              </TableCell>
            </TableRow>
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}

function ReceiptRows({
  receipt,
  linkInvoices,
}: {
  receipt: PaymentReceipt;
  linkInvoices: boolean;
}) {
  return (
    <>
      {receipt.lines.map((line, i) => {
        const first = i === 0;
        return (
          <TableRow key={`${line.invoiceNumber}-${i}`}>
            <TableCell>
              {first && (
                <>
                  <Link
                    href={`/customers/${receipt.customerNumber}`}
                    className="font-medium hover:underline">
                    {receipt.customerName}
                  </Link>
                  <span className="text-muted-foreground block text-xs">
                    {receipt.customerNumber}
                  </span>
                </>
              )}
            </TableCell>
            <TableCell>
              {first &&
                (receipt.paymentMethod ? (
                  PAYMENT_METHOD_LABEL[receipt.paymentMethod]
                ) : (
                  <span className="text-muted-foreground">Not recorded</span>
                ))}
            </TableCell>
            <TableCell className="font-mono">
              {first && receipt.paymentRef}
            </TableCell>
            <TableCell className="font-mono">
              {linkInvoices ? (
                <Link
                  href={`/invoices/${line.invoiceNumber}`}
                  className="hover:underline">
                  {line.invoiceNumber}
                </Link>
              ) : (
                line.invoiceNumber
              )}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatCurrency(line.invoiceAmount)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatCurrency(line.amount)}
            </TableCell>
            <TableCell className="text-right font-semibold tabular-nums">
              {first && formatCurrency(receipt.total)}
            </TableCell>
          </TableRow>
        );
      })}
    </>
  );
}
