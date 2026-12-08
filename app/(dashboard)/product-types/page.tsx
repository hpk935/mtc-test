import { ReferenceCodeListPage } from '@/features/reference-codes/components/reference-code-pages';

export default function ProductTypesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; search?: string }>;
}) {
  return (
    <ReferenceCodeListPage kind="productType" searchParams={searchParams} />
  );
}
