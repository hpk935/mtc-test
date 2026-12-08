import { EditReferenceCodePage } from '@/features/reference-codes/components/reference-code-pages';

export default function EditProductTypePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return <EditReferenceCodePage kind="productType" params={params} />;
}
