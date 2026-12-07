import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  findCustomerByNumber,
  getSalespersons,
  getShipToAddresses,
} from '@/features/customers/queries';
import {
  getInvoicesByCustomer,
  getOpenInvoicesByCustomer,
  getPaymentsByCustomer,
} from '@/features/invoices/queries';
import { getCustomerAvailableCredit } from '@/features/invoices/credit';
import { formatCurrency } from '@/lib/utils';
import { CustomerForm } from '@/features/customers/components/customer-form';
import { ReceivePaymentDialog } from '@/features/invoices/components/receive-payment-dialog';
import {
  getTermOptions,
  getTerritoryOptions,
  getFreightTermOptions,
} from '@/features/reference-codes/queries';
import { PurchaseHistory } from '@/features/customers/components/customer-orders';
import { PaymentHistory } from '@/features/customers/components/customer-payments';
import { CustomerHistory } from '@/features/customers/components/customer-history';
import { requirePermission } from '@/lib/auth';

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ customerNumber: string }>;
  searchParams: Promise<{ invoicesPage?: string; paymentsPage?: string }>;
}) {
  const session = await requirePermission('customers:view');
  const { customerNumber } = await params;
  const { invoicesPage, paymentsPage } = await searchParams;
  const invoicesCurrentPage = Math.max(1, Number(invoicesPage) || 1);
  const paymentsCurrentPage = Math.max(1, Number(paymentsPage) || 1);

  const [
    customer,
    salespersons,
    shipToResult,
    invoicesResult,
    paymentsResult,
    credit,
    openInvoices,
  ] = await Promise.all([
    findCustomerByNumber(customerNumber),
    getSalespersons(),
    getShipToAddresses(customerNumber),
    getInvoicesByCustomer(customerNumber, { page: invoicesCurrentPage }),
    getPaymentsByCustomer(customerNumber, { page: paymentsCurrentPage }),
    // Overpayment credit not yet applied to another invoice.
    getCustomerAvailableCredit(customerNumber),
    // For one payment (say, a check) covering several invoices.
    getOpenInvoicesByCustomer(customerNumber),
  ]);

  if (!customer) {
    notFound();
  }

  const shipToAddresses = shipToResult.rows;

  const [termOptions, territoryOptions, freightTermOptions] = await Promise.all(
    [
      getTermOptions(customer.termCode),
      getTerritoryOptions(customer.territoryCode),
      getFreightTermOptions(customer.defaultFreightTerm),
    ],
  );

  const customerData = {
    customerNumber: customer.customerNumber,
    customerName: customer.customerName,
    primaryContactName: customer.primaryContactName,
    billingAddress1: customer.billingAddress1,
    billingAddress2: customer.billingAddress2,
    billingCity: customer.billingCity,
    billingStateCode: customer.billingStateCode,
    billingPostalCode: customer.billingPostalCode,
    countryCode: customer.countryCode,
    mainPhone: customer.mainPhone,
    phoneExtension: customer.phoneExtension,
    faxNumber: customer.faxNumber,
    mainEmail: customer.mainEmail,
    taxId: customer.taxId,
    termCode: customer.termCode,
    territoryCode: customer.territoryCode,
    salespersonCode: customer.salespersonCode,
    defaultFreightTerm: customer.defaultFreightTerm,
    accountStatus: customer.accountStatus,
    accountOpenDate: customer.accountOpenDate,
    customerNote: customer.customerNote,
  };

  return (
    <div className="flex w-full flex-col gap-6">
      <Button variant="ghost" size="sm" asChild className="w-fit">
        <Link href="/customers">
          <ArrowLeft className="mr-2 size-4" />
          Back to Customers
        </Link>
      </Button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {customer.customerName}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Customer {customerNumber}
          </p>
          <p className="mt-1 text-sm">
            <span className="text-muted-foreground">Credit available:</span>{' '}
            <span
              className={
                credit > 0
                  ? 'font-semibold text-green-700 dark:text-green-400'
                  : 'text-muted-foreground'
              }>
              {formatCurrency(credit)}
            </span>
          </p>
        </div>
        {session.role === 'admin' && (
          <ReceivePaymentDialog
            customerNumber={customerNumber}
            customerName={customer.customerName}
            openInvoices={openInvoices}
          />
        )}
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <div className="xl:col-span-3">
          <CustomerForm
            key={String(customer.updatedAt)}
            salespersons={salespersons}
            termOptions={termOptions}
            territoryOptions={territoryOptions}
            freightTermOptions={freightTermOptions}
            customer={customerData}
            mode="edit"
            shipToAddresses={shipToAddresses}
            readOnly={session.role !== 'admin'}
          />
        </div>
        <div className="xl:col-span-2">
          <div className="sticky top-6">
            <CustomerHistory
              purchaseCount={invoicesResult.totalCount}
              paymentCount={paymentsResult.totalCount}
              purchases={
                <PurchaseHistory
                  invoices={invoicesResult.invoices}
                  totalCount={invoicesResult.totalCount}
                  totalPages={invoicesResult.totalPages}
                  currentPage={invoicesCurrentPage}
                />
              }
              payments={
                <PaymentHistory
                  payments={paymentsResult.payments}
                  totalCount={paymentsResult.totalCount}
                  totalPages={paymentsResult.totalPages}
                  currentPage={paymentsCurrentPage}
                />
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}
