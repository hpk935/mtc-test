import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  findInvoiceByNumber,
  getInvoiceItems,
  getOpenInvoicesByCustomer,
  getPaymentsByInvoice,
} from '@/features/invoices/queries';
import { getCustomerAvailableCredit } from '@/features/invoices/credit';
import { InvoiceDetailView } from '@/features/invoices/components/invoice-detail';
import { requirePermission } from '@/lib/auth';
import type { InvoiceStatus } from '@/features/invoices/constants';

const PRINT_BUTTON_CLASS =
  'border-primary text-primary hover:bg-primary/5 hover:text-primary/80 dark:border-primary-accent/60 dark:text-primary-accent dark:hover:bg-primary-accent/10 dark:hover:text-primary-accent';

export default async function InvoiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ invoiceNumber: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  await requirePermission('invoices:view');
  const { invoiceNumber } = await params;
  const { page: pageParam } = await searchParams;
  const itemsPage = Math.max(1, Number(pageParam) || 1);

  const [invoice, { items, totalCount, totalPages }, paymentHistory] =
    await Promise.all([
      findInvoiceByNumber(invoiceNumber),
      getInvoiceItems({ invoiceNumber, page: itemsPage }),
      getPaymentsByInvoice(invoiceNumber),
    ]);

  if (!invoice) {
    notFound();
  }

  // Credit the customer could put toward this invoice, while it's owed.
  const owed =
    invoice.invoiceStatus === 'open' ||
    invoice.invoiceStatus === 'partially_paid';
  // And the customer's open invoices, for one payment covering several.
  const [availableCredit, customerOpenInvoices] = owed
    ? await Promise.all([
        getCustomerAvailableCredit(invoice.customerNumber),
        getOpenInvoicesByCustomer(invoice.customerNumber),
      ])
    : [0, []];

  return (
    <div className="flex w-full flex-col gap-6">
      <Button variant="ghost" size="sm" asChild className="w-fit">
        <Link href="/invoices">
          <ArrowLeft className="mr-2 size-4" />
          Back to Invoices
        </Link>
      </Button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Invoice {invoiceNumber}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {invoice.customerName} &middot; {invoice.invoiceDate}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            className={PRINT_BUTTON_CLASS}
            asChild>
            <Link href={`/invoices/${invoiceNumber}/print`} target="_blank">
              <Printer className="mr-2 size-4" />
              Print Invoice
            </Link>
          </Button>
          {/* The packing list goes in the shipment; a voided invoice doesn't
              ship. */}
          {invoice.invoiceStatus !== 'voided' && (
            <Button
              variant="outline"
              size="sm"
              className={PRINT_BUTTON_CLASS}
              asChild>
              <Link
                href={`/invoices/${invoiceNumber}/packing-list`}
                target="_blank">
                <Printer className="mr-2 size-4" />
                Print Packing List
              </Link>
            </Button>
          )}
        </div>
      </div>
      <InvoiceDetailView
        invoice={invoice}
        invoiceStatus={invoice.invoiceStatus as InvoiceStatus}
        items={items}
        currentPage={itemsPage}
        totalPages={totalPages}
        totalCount={totalCount}
        payments={paymentHistory}
        availableCredit={availableCredit}
        customerOpenInvoices={customerOpenInvoices}
      />
    </div>
  );
}
