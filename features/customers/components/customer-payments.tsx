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
import { DataTablePagination } from '@/components/data/data-table-pagination';
import { formatCurrency, formatDate } from '@/lib/utils';
import type { CustomerPaymentItem } from '@/features/invoices/queries';
import { PAYMENT_METHOD_LABEL } from '@/features/invoices/constants';

const PAGE_SIZE = 10;

interface PaymentHistoryProps {
  payments: CustomerPaymentItem[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
}

/** Money the customer has paid on their invoices, newest first. */
export function PaymentHistory({
  payments,
  totalCount,
  totalPages,
  currentPage,
}: PaymentHistoryProps) {
  if (totalCount === 0) {
    return (
      <div className="text-muted-foreground flex items-center justify-center py-12 text-sm">
        No payments from this customer.
      </div>
    );
  }

  return (
    <>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Invoice #</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Reference</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.map((payment) => (
              <ClickableRow
                key={payment.id}
                href={`/invoices/${payment.invoiceNumber}`}>
                <TableCell>{formatDate(payment.paymentDate)}</TableCell>
                <TableCell className="font-medium">
                  <Link href={`/invoices/${payment.invoiceNumber}`}>
                    {payment.invoiceNumber}
                  </Link>
                </TableCell>
                <TableCell className="text-right">
                  {formatCurrency(Number(payment.amount))}
                </TableCell>
                <TableCell>
                  {/* None on payments from before methods were recorded. */}
                  {payment.paymentMethod ? (
                    PAYMENT_METHOD_LABEL[payment.paymentMethod]
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {payment.paymentRef || '—'}
                </TableCell>
              </ClickableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <DataTablePagination
        currentPage={currentPage}
        totalPages={totalPages}
        totalCount={totalCount}
        pageSize={PAGE_SIZE}
        label="payments"
        paramName="paymentsPage"
      />
    </>
  );
}
