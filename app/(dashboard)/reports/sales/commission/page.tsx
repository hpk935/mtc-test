import { Suspense } from 'react';
import { DataTablePagination } from '@/components/data/data-table-pagination';
import { ReportPageShell } from '@/features/reports/components/report-page-shell';
import { ReportStats } from '@/features/reports/components/report-stats';
import { ReportPrintButton } from '@/features/reports/components/report-print-button';
import { ReportDateInput } from '@/features/reports/components/report-date-input';
import { ReportSelectFilter } from '@/features/reports/components/report-select-filter';
import {
  getCommissionReport,
  getSalespersonOptions,
} from '@/features/reports/sales/queries';
import { periodOrMonthToDate } from '@/features/reports/service';
import {
  COMMISSION_PERIOD_LABEL,
  commissionReportFiltersSchema,
} from '@/features/reports/sales/validation';
import { CommissionTable } from '@/features/reports/sales/components/commission-table';
import { formatCurrency, formatDate } from '@/lib/utils';

const DATE_BY_OPTIONS = [
  { label: 'Invoice date', value: 'invoice' },
  { label: 'Paid date (paid in full)', value: 'paid' },
];

export default async function CommissionReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const raw = await searchParams;
  const filters = commissionReportFiltersSchema.parse(raw);
  const salespeople = await getSalespersonOptions();
  const salespersonOptions = salespeople.map((s) => ({
    label: `${s.name} (${s.employeeId})`,
    value: s.employeeId,
  }));
  const period = periodOrMonthToDate(filters);

  return (
    <ReportPageShell
      title="Commission Report"
      description="A salesperson's invoices over a period, with sales (invoice total), shipping and cost. Pick Paid date to see only invoices paid in full in the period. Voided invoices aren't included.">
      <Suspense fallback={null}>
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ReportSelectFilter
            paramName="salesperson"
            label="Salesperson"
            options={salespersonOptions}
            allLabel="Select a salesperson"
            includeAll={false}
          />
          <ReportSelectFilter
            paramName="dateBy"
            label="Date by"
            options={DATE_BY_OPTIONS}
            defaultValue="invoice"
            includeAll={false}
          />
          <ReportDateInput
            paramName="startDate"
            label="From"
            defaultValue={period.startDate}
          />
          <ReportDateInput
            paramName="endDate"
            label="To"
            defaultValue={period.endDate}
          />
        </div>
      </Suspense>

      {!filters.salesperson ? (
        <div className="text-muted-foreground rounded-lg border border-dashed p-10 text-center text-sm">
          Pick a salesperson above to see their invoices.
        </div>
      ) : (
        <CommissionResults
          filters={{ ...filters, salesperson: filters.salesperson }}
          salespersonName={
            salespeople.find((s) => s.employeeId === filters.salesperson)
              ?.name ?? filters.salesperson
          }
        />
      )}
    </ReportPageShell>
  );
}

async function CommissionResults({
  filters,
  salespersonName,
}: {
  filters: Parameters<typeof getCommissionReport>[0];
  salespersonName: string;
}) {
  const data = await getCommissionReport(filters);
  const { startDate, endDate } = data.periodRange;

  return (
    <>
      <ReportStats
        items={[
          {
            label: 'Invoices',
            value: data.totals.invoiceCount.toLocaleString(),
          },
          {
            label: 'Sales Amount',
            value: formatCurrency(data.totals.salesAmount),
            hint: 'Invoice totals, shipping included',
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

      <div className="rounded-lg border">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div className="text-sm">
            <span className="font-semibold">{salespersonName}</span>
            <span className="text-muted-foreground block text-xs">
              {COMMISSION_PERIOD_LABEL[filters.dateBy]} {formatDate(startDate)}{' '}
              – {formatDate(endDate)}
            </span>
          </div>
          <ReportPrintButton path="/reports/sales/commission" />
        </div>
        <DataTablePagination
          currentPage={data.page}
          totalPages={data.totalPages}
          totalCount={data.totalCount}
          pageSize={data.pageSize}
          label="invoices"
        />
        <CommissionTable rows={data.rows} totals={data.totals} />
      </div>
    </>
  );
}
