import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCurrency, formatDate } from '@/lib/utils';
import type { CommissionReport } from '@/features/reports/sales/queries';

const UNPAID_VARIANT: Record<string, 'secondary' | 'warning'> = {
  open: 'secondary',
  partially_paid: 'warning',
};

const UNPAID_LABEL: Record<string, string> = {
  open: 'Open',
  partially_paid: 'Partial',
};

export function CommissionTable({
  rows,
  totals,
  linkInvoices = true,
}: {
  rows: CommissionReport['rows'];
  totals: CommissionReport['totals'];
  linkInvoices?: boolean;
}) {
  if (rows.length === 0) {
    return (
      <div className="text-muted-foreground flex items-center justify-center py-12 text-sm">
        No invoices for this salesperson in the selected period.
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Invoice #</TableHead>
          <TableHead>Customer</TableHead>
          <TableHead>Invoice Date</TableHead>
          <TableHead className="text-right">Sales Amount</TableHead>
          <TableHead className="text-right">Shipping</TableHead>
          <TableHead className="text-right">Cost</TableHead>
          <TableHead>Paid</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.invoiceNumber}>
            <TableCell className="font-mono font-medium">
              {linkInvoices ? (
                <Link
                  href={`/invoices/${r.invoiceNumber}`}
                  className="hover:underline">
                  {r.invoiceNumber}
                </Link>
              ) : (
                r.invoiceNumber
              )}
            </TableCell>
            <TableCell>
              <Link
                href={`/customers/${r.customerNumber}`}
                className="hover:underline">
                {r.customerName}
              </Link>
              <span className="text-muted-foreground block text-xs">
                {r.customerNumber}
              </span>
            </TableCell>
            <TableCell>{formatDate(r.invoiceDate)}</TableCell>
            <TableCell className="text-right tabular-nums">
              {formatCurrency(r.salesAmount)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatCurrency(r.shippingAmount)}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatCurrency(r.costAmount)}
            </TableCell>
            <TableCell>
              {r.invoiceStatus === 'paid' ? (
                // A few imported invoices are paid with no date recorded.
                r.paidDate ? (
                  formatDate(r.paidDate)
                ) : (
                  <Badge variant="success">Paid</Badge>
                )
              ) : (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={UNPAID_VARIANT[r.invoiceStatus] ?? 'secondary'}>
                    {UNPAID_LABEL[r.invoiceStatus] ?? r.invoiceStatus}
                  </Badge>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {formatCurrency(r.balanceDue)} due
                  </span>
                </span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell colSpan={3} className="font-semibold">
            Period totals ({totals.invoiceCount.toLocaleString()}{' '}
            {totals.invoiceCount === 1 ? 'invoice' : 'invoices'})
          </TableCell>
          <TableCell className="text-right font-semibold tabular-nums">
            {formatCurrency(totals.salesAmount)}
          </TableCell>
          <TableCell className="text-right font-semibold tabular-nums">
            {formatCurrency(totals.shippingAmount)}
          </TableCell>
          <TableCell className="text-right font-semibold tabular-nums">
            {formatCurrency(totals.costAmount)}
          </TableCell>
          <TableCell />
        </TableRow>
      </TableFooter>
    </Table>
  );
}
