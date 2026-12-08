import { Suspense } from 'react';
import { DataTablePagination } from '@/components/data/data-table-pagination';
import { ReportPageShell } from '@/features/reports/components/report-page-shell';
import { ReportStats } from '@/features/reports/components/report-stats';
import { ReportPrintButton } from '@/features/reports/components/report-print-button';
import { ReportDateInput } from '@/features/reports/components/report-date-input';
import { getPaymentReceipts } from '@/features/reports/sales/queries';
import { paymentReceiptsFiltersSchema } from '@/features/reports/sales/validation';
import {
  PaymentReceiptsTable,
  paymentMethodTotalEntries,
} from '@/features/reports/sales/components/payment-receipts-table';
import { formatCurrency, formatDate } from '@/lib/utils';

export default async function PaymentReceiptsReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const raw = await searchParams;
  const filters = paymentReceiptsFiltersSchema.parse(raw);
  const data = await getPaymentReceipts(filters);
  const { startDate, endDate } = data.periodRange;

  return (
    <ReportPageShell
      title="Payment Receipt Report"
      description="Payments received by date, one receipt per check or payment, with daily totals by payment method. Customer credit moved between invoices isn't money received, so it isn't listed.">
      <Suspense fallback={null}>
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ReportDateInput
            paramName="startDate"
            label="From"
            defaultValue={startDate}
          />
          <ReportDateInput
            paramName="endDate"
            label="To"
            defaultValue={endDate}
          />
        </div>
      </Suspense>

      <ReportStats
        items={[
          {
            label: 'Total Received',
            value: formatCurrency(data.totals.total),
            hint: `${data.totals.receiptCount.toLocaleString()} receipts`,
          },
          ...paymentMethodTotalEntries(data.totals.byMethod).map((m) => ({
            label: m.label,
            value: formatCurrency(m.amount),
            hint:
              m.key === 'unrecorded'
                ? 'From before payment methods were recorded'
                : undefined,
          })),
        ]}
        className="xl:grid-cols-6"
      />

      <div className="rounded-lg border">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <span className="text-sm font-semibold">
            {formatDate(startDate)} – {formatDate(endDate)}
          </span>
          <ReportPrintButton path="/reports/sales/payment-receipts" />
        </div>
        <DataTablePagination
          currentPage={data.page}
          totalPages={data.totalPages}
          totalCount={data.totalCount}
          pageSize={data.pageSize}
          label="days"
        />
        <PaymentReceiptsTable days={data.days} />
      </div>
    </ReportPageShell>
  );
}
