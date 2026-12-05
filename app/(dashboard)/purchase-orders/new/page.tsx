import { requireAdmin } from '@/lib/auth';
import { FormPage } from '@/components/form-page';
import { getActiveVendorsForSelect } from '@/features/vendors/queries';
import { PurchaseOrderForm } from '@/features/vendors/components/purchase-order-form';

export default async function NewPurchaseOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ vendorId?: string }>;
}) {
  await requireAdmin();
  const vendors = await getActiveVendorsForSelect();
  const { vendorId } = await searchParams;
  const parsed = vendorId ? Number(vendorId) : NaN;
  const defaultVendorId =
    Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;

  return (
    <FormPage
      title="New Purchase Order"
      description="Draft a purchase order. Stock only updates when items are received.">
      <PurchaseOrderForm
        vendors={vendors}
        defaultVendorId={defaultVendorId}
        mode="create"
      />
    </FormPage>
  );
}
