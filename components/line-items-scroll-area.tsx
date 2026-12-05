/**
 * A form's line items in a box of capped height, so a long list doesn't
 * stretch the page: the column headings stay at the top and the totals at
 * the bottom, and only the lines scroll between them. On narrow screens all
 * three scroll sideways together.
 *
 * Its scroll padding keeps a line that gets focus (Enter moving on, a line
 * being added) out from under the headings and totals: scroll-pt-12 covers
 * one row of headings, scroll-pb-20 up to two rows of totals. Taller ones
 * need more. The headings and totals are opaque in the page's background
 * colour, for forms that sit on the page rather than in a card.
 *
 * The invoice page caps its line items at the same 60svh.
 */
export function LineItemsScrollArea({
  header,
  footer,
  contentClassName,
  children,
}: {
  header: React.ReactNode;
  footer: React.ReactNode;
  /** Classes for the headings, lines and totals together, e.g. a min width. */
  contentClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-slot="line-items-scroll-area"
      className="max-h-[60svh] scroll-pt-12 scroll-pb-20 overflow-auto rounded-lg border">
      <div className={contentClassName}>
        <div className="bg-background sticky top-0 z-10 border-b px-3 py-2">
          {header}
        </div>
        <div className="p-3">{children}</div>
        <div className="bg-background sticky bottom-0 z-10 border-t px-3 py-3">
          {footer}
        </div>
      </div>
    </div>
  );
}
