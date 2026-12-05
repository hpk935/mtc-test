/**
 * A page holding one long form, such as an order or a purchase order. It
 * fills the screen below the app header: the page title stays at the top and
 * the form's action bar at the bottom, and only the fields scroll between.
 *
 * The form inside is `flex min-h-0 flex-1 flex-col`, with its fields in a
 * `FormPageBody` followed by its `FormActionBar`. The dashboard layout gives
 * the page a fixed height when it finds `data-slot="form-page"`.
 */
export function FormPage({
  title,
  description,
  children,
}: {
  title: React.ReactNode;
  description: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    // Spans the content area's side and bottom padding (its parts pad
    // themselves instead), so the dividers run edge to edge, the scrollbar
    // sits at the edge and the action bar reaches the bottom of the screen.
    <div
      data-slot="form-page"
      className="-mx-4 -mb-4 flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b px-4 pb-4">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{description}</p>
      </div>
      {children}
    </div>
  );
}

/** The part of a FormPage's form that scrolls: everything but its actions. */
export function FormPageBody({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-slot="form-page-body"
      className="min-h-0 flex-1 space-y-8 overflow-y-auto px-4 py-6">
      {children}
    </div>
  );
}
