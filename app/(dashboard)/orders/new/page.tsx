import { FormPage } from '@/components/form-page';
import { getSalespersons } from '@/features/customers/queries';
import { OrderForm } from '@/features/orders/components/order-form';
import {
  getFreightTermOptions,
  getTermOptions,
} from '@/features/reference-codes/queries';
import { requireAdmin } from '@/lib/auth';

export default async function NewOrderPage() {
  await requireAdmin();
  const [salespersons, termOptions, freightTermOptions] = await Promise.all([
    getSalespersons(),
    getTermOptions(),
    getFreightTermOptions(),
  ]);

  return (
    <FormPage
      title="New Order"
      description="Create a new customer order with line items.">
      <OrderForm
        salespersons={salespersons}
        termOptions={termOptions}
        freightTermOptions={freightTermOptions}
      />
    </FormPage>
  );
}
