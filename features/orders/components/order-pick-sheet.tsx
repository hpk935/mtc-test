'use client';

import { COMPANY } from '@/lib/constants';
import { formatCurrency } from '@/lib/utils';
import { buildPickList, LINES_PER_PAGE, pickListPages } from '../pick-list';
import type { OrderPrintData } from '../queries';

/** YYYY-MM-DD → MM/DD/YYYY without a time-zone round-trip. */
function formatDate(iso: string | null): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${m}/${d}/${y}`;
}

/** A write-in rule for the warehouse to fill by hand: the pick-off check
 *  beside each qty and the carton count are the same width. */
function Blank({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-block w-12 border-b border-gray-900 align-bottom ${className}`}>
      &nbsp;
    </span>
  );
}

/** Logo left, company centred on the page, pick list identity right, as on
 *  the invoice. */
function Letterhead({ order }: { order: OrderPrintData['order'] }) {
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
          PICK LIST
        </p>
        <div>
          <p>
            <span className="font-medium">Order No.:</span> {order.orderNumber}
          </p>
          <p>
            <span className="font-medium">Date:</span>{' '}
            {formatDate(order.orderDate)}
          </p>
          <p>
            <span className="font-medium">Customer No.:</span>{' '}
            {order.customerNumber}
          </p>
        </div>
      </div>
    </header>
  );
}

/** Everything above the line items, printed at the top of every page. */
function PickListHeader({
  order,
  salesperson,
}: {
  order: OrderPrintData['order'];
  salesperson: string | null;
}) {
  return (
    <>
      <Letterhead order={order} />

      {/* Customer (bill-to) left, Ship To right */}
      <div className="grid grid-cols-[5.5rem_1fr_5.5rem_1fr] gap-x-2">
        <span>Sold To:</span>
        <div>
          <p>{order.customerName}</p>
          {order.billingAddress1 && <p>{order.billingAddress1}</p>}
          {order.billingAddress2 && <p>{order.billingAddress2}</p>}
          {order.billingCity && (
            <p>
              {order.billingCity}, {order.billingStateCode}{' '}
              {order.billingPostalCode}
            </p>
          )}
          {order.mainPhone && <p>{order.mainPhone}</p>}
        </div>
        <span>Ship To:</span>
        <div>
          <p>{order.shipToName}</p>
          <p>{order.shipToAddress1}</p>
          {order.shipToAddress2 && <p>{order.shipToAddress2}</p>}
          <p>
            {order.shipToCity}, {order.shipToStateCode} {order.shipToPostalCode}
          </p>
        </div>
      </div>

      {/* Sections are ruled off like the letterhead */}
      <hr className="my-1.5 border-gray-300" />

      {/* Order terms strip, ruled under the labels as on the paper form —
          the required date is the order date. */}
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-gray-300 text-left">
            <th className="pb-1 font-normal">CUST P.O.#:</th>
            <th className="pb-1 font-normal">TERMS:</th>
            <th className="pb-1 font-normal">SALESPERSON:</th>
            <th className="pb-1 font-normal">SHIP VIA:</th>
            <th className="pb-1 font-normal">REQUIRED DATE:</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="pt-1">{order.customerPoReference}</td>
            <td className="pt-1">{order.termDescription ?? order.termCode}</td>
            <td className="pt-1">{salesperson}</td>
            <td className="pt-1">{order.freightTerm}</td>
            <td className="pt-1">{formatDate(order.orderDate)}</td>
          </tr>
        </tbody>
      </table>

      {order.shippingNote && (
        <p className="mt-1.5 whitespace-pre-wrap">NOTE: {order.shippingNote}</p>
      )}

      <hr className="my-1.5 border-gray-300" />
    </>
  );
}

interface OrderPickSheetProps {
  data: OrderPrintData;
}

/**
 * The header follows the invoice's; the rest is laid out after the legacy
 * ORDER / PICKING LIST form. Each page is its own sheet of 15 lines under
 * the whole header, so every printed page reads on its own.
 */
export function OrderPickSheet({ data }: OrderPickSheetProps) {
  const { order } = data;
  const { lines, totals } = buildPickList(data.items);
  const pages = pickListPages(lines);

  const salesperson =
    order.salespersonFirstName && order.salespersonLastName
      ? `${order.salespersonFirstName} ${order.salespersonLastName}`
      : order.salespersonCode;

  return (
    <>
      {/* Print button — hidden on paper */}
      <div className="sticky top-0 z-10 flex items-center justify-end border-b bg-white px-6 py-3 print:hidden">
        <button
          onClick={() => window.print()}
          className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800">
          Print Pick List
        </button>
      </div>

      {/* Printable content — one fixed letter-size sheet (8.5 x 11in) per
          page, so mobile sees the real paper proportions and scrolls
          horizontally if needed. Print overrides remove the size/border and
          start each sheet on a new page. */}
      <div className="overflow-x-auto bg-gray-100 px-4 py-6 print:overflow-visible print:bg-white print:p-0">
        <div className="mx-auto w-204 space-y-6 print:w-full print:space-y-0">
          {pages.map((pageLines, pageIndex) => {
            const isLastPage = pageIndex === pages.length - 1;
            return (
              <div
                key={pageIndex}
                className="print-sheet print-pick-list min-h-264 break-after-page bg-white p-12 font-mono text-xs! text-gray-900 shadow-sm ring-1 ring-gray-200 last:break-after-auto print:min-h-0 print:px-[4mm]! print:pt-0! print:pb-0! print:shadow-none print:ring-0">
                <PickListHeader order={order} salesperson={salesperson} />

                {/* Line items, two printed rows each, laid out as on the
                    paper form: the warehouse marks the pick above the check
                    line on the second row, and the second row ends with the
                    min/max pack and the item number again. */}
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-gray-300 text-left align-top">
                      <th className="w-12" />
                      <th className="w-28 pb-1 font-normal">QTY</th>
                      <th className="pb-1 font-normal">
                        ITEM NO
                        <br />
                        DESCRIPTION
                      </th>
                      <th className="w-16 pb-1 text-right font-normal">WT.</th>
                      <th className="w-16 pb-1 text-right font-normal">C.F.</th>
                      <th className="w-20 pb-1 text-right font-normal">
                        PRICE
                      </th>
                      <th className="w-14 pb-1 pl-2 font-normal">CARTON</th>
                      <th className="w-px" />
                    </tr>
                  </thead>
                  {pageLines.map((line, index) => {
                    const unit = line.unitSoldBy ?? '';
                    return (
                      <tbody key={line.id} className="break-inside-avoid">
                        <tr>
                          <td className="pt-1.5 whitespace-nowrap">
                            # {pageIndex * LINES_PER_PAGE + index + 1}
                          </td>
                          <td className="pt-1.5 whitespace-nowrap">
                            {line.qtyOrdered} {unit}
                          </td>
                          <td className="pt-1.5">{line.itemNumber}</td>
                          <td className="pt-1.5 text-right">
                            {line.weight.toFixed(2)}
                          </td>
                          <td className="pt-1.5 text-right">
                            {line.cube.toFixed(3)}
                          </td>
                          <td className="pt-1.5 text-right">
                            {formatCurrency(Number(line.netPrice))}
                          </td>
                          <td className="pt-1.5 pl-2">
                            <Blank />
                          </td>
                          <td />
                        </tr>
                        <tr className="align-top">
                          <td />
                          {/* Pick-off check, beside and below the qty */}
                          <td className="pl-14">
                            <Blank />
                          </td>
                          <td colSpan={5} className="pl-[1ch]">
                            {line.description}
                          </td>
                          <td className="pl-2 whitespace-nowrap">
                            {line.minQty && line.maxQty
                              ? `( ${line.minQty} ${unit} / ${line.maxQty} ${unit} ) `
                              : null}
                            {line.itemNumber}
                          </td>
                        </tr>
                      </tbody>
                    );
                  })}
                  {isLastPage && (
                    <tbody className="break-inside-avoid">
                      <tr>
                        <td
                          colSpan={8}
                          className="border-b border-gray-300 pt-1"
                        />
                      </tr>
                      <tr>
                        <td colSpan={8} className="pt-1">
                          TOTAL:
                        </td>
                      </tr>
                      <tr>
                        <td />
                        <td>{totals.qty}</td>
                        <td
                          colSpan={2}
                          className="text-right whitespace-nowrap">
                          {totals.weight.toFixed(2)} LB
                        </td>
                        <td
                          colSpan={2}
                          className="text-right whitespace-nowrap">
                          {totals.cube.toFixed(3)} CU FT
                        </td>
                        <td colSpan={2} className="pl-2 whitespace-nowrap">
                          Total {formatCurrency(totals.amount)}
                        </td>
                      </tr>
                    </tbody>
                  )}
                </table>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
