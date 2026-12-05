import { notFound, redirect } from 'next/navigation';
import { FormPage } from '@/components/form-page';
import { getSalespersons } from '@/features/customers/queries';
import { getOrderForEdit } from '@/features/orders/queries';
import { OrderForm } from '@/features/orders/components/order-form';
import {
  getFreightTermOptions,
  getTermOptions,
} from '@/features/reference-codes/queries';
import { requireAdmin } from '@/lib/auth';

export default async function EditOrderPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  await requireAdmin();
  const { orderNumber } = await params;

  const [data, salespersons] = await Promise.all([
    getOrderForEdit(orderNumber),
    getSalespersons(),
  ]);

  if (!data) notFound();
  // Only open orders are editable; send anything else back to its detail page.
  if (data.order.orderStatus !== 'open') redirect(`/orders/${orderNumber}`);

  const [termOptions, freightTermOptions] = await Promise.all([
    getTermOptions(data.order.termCode),
    getFreightTermOptions(data.order.freightTerm),
  ]);

  const initialData = {
    customerNumber: data.order.customerNumber,
    customerName: data.customerName ?? data.order.customerNumber,
    salespersonCode: data.order.salespersonCode,
    orderDate: data.order.orderDate,
    customerPoReference: data.order.customerPoReference,
    freightTerm: data.order.freightTerm,
    shipToId: data.order.shipToId,
    termCode: data.order.termCode,
    freightAmount: data.order.freightAmount,
    salesTaxAmount: data.order.salesTaxAmount,
    shippingNote: data.order.shippingNote,
    lineItems: data.items,
  };

  return (
    <FormPage
      title={`Edit Order ${orderNumber}`}
      description="Update order details and line items.">
      <OrderForm
        salespersons={salespersons}
        termOptions={termOptions}
        freightTermOptions={freightTermOptions}
        orderNumber={orderNumber}
        initialData={initialData}
      />
    </FormPage>
  );
}
