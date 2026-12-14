'use client';

import { useState } from 'react';
import { COMPANY } from '@/lib/constants';
import { invoicePages, packingListPages, totalsLines } from '../print-pages';
import type { InvoicePrintData } from '../queries';

type Invoice = InvoicePrintData['invoice'];
type InvoiceItem = InvoicePrintData['items'][number];

const INVOICE_POLICIES = [
  'All claims (price, shortage, damage) must be made within 5 days after receipt of goods.',
  'We accept payment by company check, money order, cashier’s check, Visa, Mastercard, or American Express. A $25.00 bounced check fee will be charged for each returned check.',
  'A late fee of 25% of the outstanding balance will be added to any invoice which is 90 days overdue.',
  'Customer will be responsible for all Collection and Legal Fees to collect overdue amounts.',
];

function formatCurrency(value: string | number): string {
  return `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** YYYY-MM-DD → MM/DD/YYYY without a time-zone round-trip. */
function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${m}/${d}/${y}`;
}

function InfoCell({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="px-3 py-2">
      <p className="text-[10px] font-semibold tracking-wider text-gray-400 uppercase">
        {label}
      </p>
      <p className="font-medium">{children || '—'}</p>
    </div>
  );
}

/** Which sheet of how many, within the invoice or the packing list. */
interface PageOf {
  page: number;
  pages: number;
}

/** Logo left, company centred on the page, invoice identity right, as on
 *  the pick list. The page number sits here, not in the bottom margin, so
 *  the invoice and the packing list printed after it each count their own
 *  pages. */
function Letterhead({
  invoice,
  title,
  pageOf,
}: {
  invoice: Invoice;
  title: string;
  pageOf: PageOf;
}) {
  const isVoided = invoice.invoiceStatus === 'voided';

  return (
    <header className="mb-2 grid grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-gray-300 pb-2 font-sans">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/mtc-logo.webp"
        alt={COMPANY.legalName}
        className="h-auto w-28"
      />
      <div className="space-y-1.5 text-center text-xs text-gray-600">
        <h1 className="text-sm leading-tight font-bold text-gray-900 uppercase">
          {COMPANY.legalName}
        </h1>
        <div>
          <p>{COMPANY.address1}</p>
          <p>{COMPANY.cityStateZip}</p>
        </div>
        <div>
          <p>Tel: {COMPANY.phone}</p>
          <p>{COMPANY.email}</p>
        </div>
      </div>
      <div className="space-y-1.5 justify-self-end text-right text-xs text-gray-600">
        <p className="text-base leading-tight font-bold tracking-wide text-gray-900">
          {title}
          {isVoided && (
            <span className="ml-2 rounded border-2 border-red-500 px-1.5 text-red-600">
              VOID
            </span>
          )}
        </p>
        <div>
          <p>
            <span className="font-medium">Number:</span> {invoice.invoiceNumber}
          </p>
          <p>
            <span className="font-medium">Date:</span>{' '}
            {formatDate(invoice.invoiceDate)}
          </p>
          <p>
            <span className="font-medium">Customer No.:</span>{' '}
            {invoice.customerNumber}
          </p>
          <p>
            Page {pageOf.page} of {pageOf.pages}
          </p>
        </div>
      </div>
    </header>
  );
}

/** Everything above the line items, printed at the top of every page. */
function InvoiceHeader({
  invoice,
  pageOf,
}: {
  invoice: Invoice;
  pageOf: PageOf;
}) {
  const salesperson =
    invoice.salespersonFirstName && invoice.salespersonLastName
      ? `${invoice.salespersonFirstName} ${invoice.salespersonLastName}`
      : invoice.salespersonCode;

  return (
    <>
      <Letterhead invoice={invoice} title="INVOICE" pageOf={pageOf} />
      <Addresses invoice={invoice} />

      {/* Order details strip */}
      <div className="mb-4 grid grid-cols-6 divide-x divide-gray-200 rounded border border-gray-200 text-sm">
        <InfoCell label="Order No.">{invoice.orderNumber}</InfoCell>
        <InfoCell label="Order Date">{formatDate(invoice.orderDate)}</InfoCell>
        <InfoCell label="Salesman">{salesperson}</InfoCell>
        <InfoCell label="Purchase Order No.">
          {invoice.customerPoReference}
        </InfoCell>
        <InfoCell label="Freight">{invoice.freightTerm}</InfoCell>
        <InfoCell label="Terms">
          {invoice.termDescription ?? invoice.termCode}
        </InfoCell>
      </div>
    </>
  );
}

/** Sold To & Ship To, on the invoice and the packing list. */
function Addresses({ invoice }: { invoice: Invoice }) {
  return (
    <div className="mt-3 mb-4 grid grid-cols-2 gap-4 text-sm">
      <div className="rounded border border-gray-200 p-3">
        <h2 className="mb-1 text-xs font-semibold tracking-wider text-gray-400 uppercase">
          Sold To
        </h2>
        <p className="font-medium">{invoice.customerName}</p>
        {invoice.billingAddress1 && <p>{invoice.billingAddress1}</p>}
        {invoice.billingAddress2 && <p>{invoice.billingAddress2}</p>}
        {invoice.billingCity && (
          <p>
            {invoice.billingCity}, {invoice.billingStateCode}{' '}
            {invoice.billingPostalCode}
          </p>
        )}
        {invoice.mainPhone && (
          <p className="text-gray-500">Tel: {invoice.mainPhone}</p>
        )}
      </div>
      <div className="rounded border border-gray-200 p-3">
        <h2 className="mb-1 text-xs font-semibold tracking-wider text-gray-400 uppercase">
          Ship To
        </h2>
        <p className="font-medium">{invoice.shipToName}</p>
        <p>{invoice.shipToAddress1}</p>
        {invoice.shipToAddress2 && <p>{invoice.shipToAddress2}</p>}
        <p>
          {invoice.shipToCity}, {invoice.shipToStateCode}{' '}
          {invoice.shipToPostalCode}
        </p>
      </div>
    </div>
  );
}

/** Qty shipped (and ordered, when short), item number and description,
 *  with pack and UPC under the description in small type. */
function ItemCells({ item }: { item: InvoiceItem }) {
  const unit = item.unitSoldBy ?? '';
  const backordered = item.qtyOrdered - item.qtyShipped;

  return (
    <>
      <td className="py-0.5 font-bold">
        {item.qtyShipped} {unit}
        {backordered > 0 && (
          <span className="block text-[10px] leading-3 font-normal text-gray-500">
            of {item.qtyOrdered} ordered
          </span>
        )}
      </td>
      <td className="py-0.5 font-mono font-medium">{item.itemNumber}</td>
      <td className="py-0.5 pr-2">
        <span>{item.description ?? '—'}</span>
        <span className="block text-[10px] leading-3 text-gray-500">
          {item.minQty && item.maxQty ? (
            <span className="mr-3">
              ( {item.minQty} {unit} / {item.maxQty} {unit} )
            </span>
          ) : null}
          {item.upcNumber && (
            <span className="font-mono">UPC {item.upcNumber}</span>
          )}
        </span>
      </td>
    </>
  );
}

/** One page's lines. The description takes the spare width so it stays on
 *  one line; pack and UPC sit under it in small type. */
function LineItemsTable({ items }: { items: InvoiceItem[] }) {
  return (
    <table className="w-full border-collapse text-xs">
      <thead>
        <tr className="border-b-2 border-gray-800 text-left">
          <th className="w-20 py-1 font-semibold">Qty Shipped</th>
          <th className="w-16 py-1 font-semibold">Item No.</th>
          <th className="py-1 font-semibold">Item Description</th>
          <th className="w-20 py-1 text-right font-semibold">Unit Price</th>
          <th className="w-24 py-1 text-right font-semibold">Extended Price</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          // Discount is the net price that replaces the unit price.
          const netPrice =
            Number(item.discount) > 0 ? item.discount : item.unitPrice;

          return (
            <tr
              key={item.id}
              className="border-b border-gray-200 align-top even:bg-gray-50">
              <ItemCells item={item} />
              <td className="py-0.5 text-right">{formatCurrency(netPrice)}</td>
              <td className="py-0.5 text-right font-medium">
                {formatCurrency(item.lineTotal)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** The shipping note and tracking number, when there are any. */
function ShippingBox({ invoice }: { invoice: Invoice }) {
  if (!invoice.shippingNote && !invoice.trackingNumber) return null;
  return (
    <div className="rounded border border-gray-200 p-2 text-sm">
      {invoice.shippingNote && (
        <p className="whitespace-pre-wrap">
          <span className="font-semibold">Shipping:</span>{' '}
          {invoice.shippingNote}
        </p>
      )}
      {invoice.trackingNumber && (
        <p>
          <span className="font-semibold">Tracking:</span>{' '}
          {invoice.trackingNumber}
        </p>
      )}
    </div>
  );
}

/** Shipping note, policies and totals, under the last page's lines. */
function InvoiceTotals({ invoice }: { invoice: Invoice }) {
  const hasPayments = Number(invoice.amountPaid) > 0;
  // What was paid, split into customer credit applied from other invoices
  // and money received.
  const creditApplied = Number(invoice.creditApplied);
  const moneyReceived = Number(invoice.amountPaid) - creditApplied;

  return (
    <div className="mt-3 space-y-3">
      <ShippingBox invoice={invoice} />

      <div className="grid grid-cols-5 items-start gap-4">
        <ul className="col-span-3 list-disc space-y-0.5 rounded border border-gray-200 p-2 pl-5 text-[10px] leading-snug text-gray-600">
          {INVOICE_POLICIES.map((policy) => (
            <li key={policy}>{policy}</li>
          ))}
        </ul>

        <div className="col-span-2 rounded border border-gray-200 p-3 text-sm">
          <div className="space-y-1.5">
            <div className="flex justify-between">
              <span className="text-gray-500">Sales Amount</span>
              <span className="font-medium">
                {formatCurrency(invoice.subtotalAmount)}
              </span>
            </div>
            {Number(invoice.salesTaxAmount) > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-500">Sales Tax</span>
                <span className="font-medium">
                  {formatCurrency(invoice.salesTaxAmount)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-gray-500">Freight</span>
              <span className="font-medium">
                {formatCurrency(invoice.freightAmount)}
              </span>
            </div>
            {Number(invoice.creditAmount) > 0 && (
              <div className="flex justify-between">
                <span className="text-gray-500">Credit Deducted</span>
                <span className="font-medium">
                  −{formatCurrency(invoice.creditAmount)}
                </span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t-2 border-gray-800 pt-2">
              <span className="font-semibold uppercase">
                {hasPayments ? 'Total' : 'Please Pay Total'}
              </span>
              <span className="text-lg font-bold">
                {formatCurrency(invoice.totalAmount)}
              </span>
            </div>
            {hasPayments && (
              <>
                {creditApplied > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Credit Applied</span>
                    <span className="font-medium">
                      −{formatCurrency(creditApplied)}
                    </span>
                  </div>
                )}
                {moneyReceived > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Amount Paid</span>
                    <span className="font-medium">
                      −{formatCurrency(moneyReceived)}
                    </span>
                  </div>
                )}
                <div className="flex items-baseline justify-between border-t pt-2">
                  <span className="font-semibold uppercase">
                    {Number(invoice.balanceDue) < 0
                      ? 'Credit Balance'
                      : 'Please Pay'}
                  </span>
                  <span className="text-lg font-bold">
                    {formatCurrency(Math.abs(Number(invoice.balanceDue)))}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The packing list's header: no salesman or terms, which are the
 *  customer's accounts business, not their warehouse's. */
function PackingListHeader({
  invoice,
  pageOf,
}: {
  invoice: Invoice;
  pageOf: PageOf;
}) {
  return (
    <>
      <Letterhead invoice={invoice} title="PACKING LIST" pageOf={pageOf} />
      <Addresses invoice={invoice} />
      <div className="mb-4 grid grid-cols-4 divide-x divide-gray-200 rounded border border-gray-200 text-sm">
        <InfoCell label="Order No.">{invoice.orderNumber}</InfoCell>
        <InfoCell label="Order Date">{formatDate(invoice.orderDate)}</InfoCell>
        <InfoCell label="Purchase Order No.">
          {invoice.customerPoReference}
        </InfoCell>
        <InfoCell label="Freight">{invoice.freightTerm}</InfoCell>
      </div>
    </>
  );
}

/** One page of the packing list: the invoice's lines without prices, and a
 *  box on each for the customer's warehouse to check off. */
function PackingListTable({ items }: { items: InvoiceItem[] }) {
  return (
    <table className="w-full border-collapse text-xs">
      <thead>
        <tr className="border-b-2 border-gray-800 text-left">
          <th className="w-20 py-1 font-semibold">Qty Shipped</th>
          <th className="w-16 py-1 font-semibold">Item No.</th>
          <th className="py-1 font-semibold">Item Description</th>
          <th className="w-16 py-1 text-center font-semibold">Received</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr
            key={item.id}
            className="border-b border-gray-200 align-top even:bg-gray-50">
            <ItemCells item={item} />
            {/* Nothing to check off on a line that didn't ship. */}
            <td className="py-0.5 text-center">
              {item.qtyShipped > 0 && (
                <span className="inline-block size-3.5 border border-gray-800 bg-white align-middle" />
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Under the packing list's last page: the shipping note, how many lines,
 *  and a line for whoever receives it to sign. (Not a unit total: lines are
 *  in different units.) */
function PackingListFooter({
  invoice,
  items,
}: {
  invoice: Invoice;
  items: InvoiceItem[];
}) {
  return (
    <div className="mt-3 space-y-3">
      <ShippingBox invoice={invoice} />
      <p className="text-sm">
        <span className="font-semibold">Total:</span> {items.length}{' '}
        {items.length === 1 ? 'line' : 'lines'}
      </p>
      <div className="flex gap-6 pt-2 text-sm">
        <p className="flex flex-1 items-end gap-2">
          <span className="whitespace-nowrap">Received by</span>
          <span className="flex-1 border-b border-gray-900" />
        </p>
        <p className="flex w-48 items-end gap-2">
          <span>Date</span>
          <span className="flex-1 border-b border-gray-900" />
        </p>
      </div>
    </div>
  );
}

const SHEET_CLASS =
  'print-sheet min-h-264 break-after-page bg-white p-12 text-gray-900 shadow-sm ring-1 ring-gray-200 last:break-after-auto print:min-h-0 print:px-[4mm]! print:pt-0! print:pb-0! print:shadow-none print:ring-0';

interface InvoicePrintSheetProps {
  data: InvoicePrintData;
}

/**
 * The invoice, then its packing list: the same lines without prices, to
 * pack in the shipment. Each page is its own sheet: the whole header above
 * that page's lines, so every printed page reads on its own. The totals
 * close the invoice's last page.
 */
export function InvoicePrintSheet({ data }: InvoicePrintSheetProps) {
  const { invoice, items } = data;
  const invoiceSheets = invoicePages(items, totalsLines(invoice));
  const packingSheets = packingListPages(items, invoice);
  // A voided invoice doesn't ship, so its packing list starts left out.
  const [withPackingList, setWithPackingList] = useState(
    invoice.invoiceStatus !== 'voided',
  );

  return (
    <>
      {/* Print button — hidden on paper */}
      <div className="sticky top-0 z-10 flex items-center justify-end gap-4 border-b bg-white px-6 py-3 print:hidden">
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={withPackingList}
            onChange={(e) => setWithPackingList(e.target.checked)}
            className="size-4"
          />
          Include packing list
        </label>
        <button
          onClick={() => window.print()}
          className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800">
          {withPackingList ? 'Print Invoice & Packing List' : 'Print Invoice'}
        </button>
      </div>

      {/* Printable content — one fixed letter-size sheet (8.5 x 11in) per
          page, so mobile sees the real paper proportions and scrolls
          horizontally if needed. Print overrides remove the size/border and
          start each sheet on a new page. */}
      <div className="overflow-x-auto bg-gray-100 px-4 py-6 print:overflow-visible print:bg-white print:p-0">
        <div className="mx-auto w-204 space-y-6 print:w-full print:space-y-0">
          {invoiceSheets.map((pageItems, pageIndex) => (
            <div key={`invoice-${pageIndex}`} className={SHEET_CLASS}>
              <InvoiceHeader
                invoice={invoice}
                pageOf={{ page: pageIndex + 1, pages: invoiceSheets.length }}
              />
              <LineItemsTable items={pageItems} />
              {pageIndex === invoiceSheets.length - 1 && (
                <InvoiceTotals invoice={invoice} />
              )}
            </div>
          ))}
          {withPackingList &&
            packingSheets.map((pageItems, pageIndex) => (
              <div key={`packing-${pageIndex}`} className={SHEET_CLASS}>
                <PackingListHeader
                  invoice={invoice}
                  pageOf={{ page: pageIndex + 1, pages: packingSheets.length }}
                />
                <PackingListTable items={pageItems} />
                {pageIndex === packingSheets.length - 1 && (
                  <PackingListFooter invoice={invoice} items={items} />
                )}
              </div>
            ))}
        </div>
      </div>
    </>
  );
}
