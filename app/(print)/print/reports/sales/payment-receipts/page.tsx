import {
  ReportPrintShell,
  ReportPrintStats,
} from '@/features/reports/components/report-print-shell';
import { getPaymentReceipts } from '@/features/reports/sales/queries';
import { paymentReceiptsFiltersSchema } from '@/features/reports/sales/validation';
import {
  PaymentReceiptsTable,
  paymentMethodTotalEntries,
} from '@/features/reports/sales/components/payment-receipts-table';
import { formatCurrency, formatDate } from '@/lib/utils';

export default async function PaymentReceiptsPrintPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const raw = await searchParams;
  const filters = paymentReceiptsFiltersSchema.parse(raw);
  // Every day in the period, not just the page on screen.
  const data = await getPaymentReceipts({
    ...filters,
    page: 1,
    pageSize: 10_000,
  });

  return (
    <ReportPrintShell
      title="Payment Receipt Report"
      subtitle={`${formatDate(data.periodRange.startDate)} – ${formatDate(
        data.periodRange.endDate,
      )}`}>
      <ReportPrintStats
        items={[
          {
            label: 'Total Received',
            value: formatCurrency(data.totals.total),
          },
          {
            label: 'Receipts',
            value: data.totals.receiptCount.toLocaleString(),
          },
          ...paymentMethodTotalEntries(data.totals.byMethod).map((m) => ({
            label: m.label,
            value: formatCurrency(m.amount),
          })),
        ]}
      />
      <PaymentReceiptsTable days={data.days} linkInvoices={false} />
    </ReportPrintShell>
  );
}
