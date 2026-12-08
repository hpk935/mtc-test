import { notFound } from 'next/navigation';
import {
  ReportPrintShell,
  ReportPrintStats,
} from '@/features/reports/components/report-print-shell';
import {
  findSalespersonByEmployeeId,
  getCommissionReport,
} from '@/features/reports/sales/queries';
import {
  COMMISSION_PERIOD_LABEL,
  commissionReportFiltersSchema,
} from '@/features/reports/sales/validation';
import { CommissionTable } from '@/features/reports/sales/components/commission-table';
import { formatCurrency, formatDate } from '@/lib/utils';

export default async function CommissionPrintPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const raw = await searchParams;
  const filters = commissionReportFiltersSchema.parse(raw);
  if (!filters.salesperson) {
    notFound();
  }

  const [data, salesperson] = await Promise.all([
    // Every invoice in the period, not just the page on screen.
    getCommissionReport({
      ...filters,
      salesperson: filters.salesperson,
      page: 1,
      pageSize: 10_000,
    }),
    findSalespersonByEmployeeId(filters.salesperson),
  ]);

  return (
    <ReportPrintShell
      title="Commission Report"
      subtitle={`${COMMISSION_PERIOD_LABEL[filters.dateBy]} ${formatDate(
        data.periodRange.startDate,
      )} – ${formatDate(data.periodRange.endDate)}`}
      meta={[
        {
          label: 'Salesperson',
          value: salesperson
            ? `${salesperson.firstName} ${salesperson.lastName} (${salesperson.employeeId})`
            : filters.salesperson,
        },
      ]}>
      <ReportPrintStats
        items={[
          {
            label: 'Invoices',
            value: data.totals.invoiceCount.toLocaleString(),
          },
          {
            label: 'Sales Amount',
            value: formatCurrency(data.totals.salesAmount),
          },
          {
            label: 'Shipping',
            value: formatCurrency(data.totals.shippingAmount),
          },
          {
            label: 'Cost',
            value: formatCurrency(data.totals.costAmount),
          },
        ]}
      />
      <CommissionTable
        rows={data.rows}
        totals={data.totals}
        linkInvoices={false}
      />
    </ReportPrintShell>
  );
}
