import { Suspense } from 'react';
import { getProducts, getProductTypesInUse } from '@/features/products/queries';
import type { ProductFilter } from '@/features/products/product-filter';
import { getProductTypeOptions } from '@/features/reference-codes/queries';
import { ProductsHeader } from '@/features/products/components/products-header';
import { ProductTable } from '@/features/products/components/product-table';
import { DataTableSearch } from '@/components/data/data-table-search';
import { DataTableFilter } from '@/components/data/data-table-filter';
import { DataTablePagination } from '@/components/data/data-table-pagination';
import { requirePermission } from '@/lib/auth';

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  { label: 'Active', value: 'active' },
  { label: 'Discontinued', value: 'discontinued' },
];

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    page?: string;
    status?: string;
    type?: string;
  }>;
}) {
  const session = await requirePermission('products:view');
  const params = await searchParams;
  const search = params.search ?? '';
  const page = Math.max(1, Number(params.page) || 1);
  const discontinued =
    params.status === 'discontinued'
      ? true
      : params.status === 'all'
        ? undefined
        : false;

  const productType =
    params.type && params.type !== 'all' ? params.type : undefined;
  const filter: ProductFilter = {
    search: search || undefined,
    discontinued,
    productType,
  };

  const [
    { products, totalCount, totalPages },
    productTypes,
    productTypeOptions,
  ] = await Promise.all([
    getProducts({ ...filter, page, pageSize: PAGE_SIZE }),
    getProductTypesInUse(),
    getProductTypeOptions(),
  ]);
  const isAdmin = session.role === 'admin';
  // Keep the chosen type in the dropdown even once no product has it (say,
  // after all of them were moved to another type).
  const typeOptions =
    productType && !productTypes.includes(productType)
      ? [...productTypes, productType].sort()
      : productTypes;

  return (
    <div className="flex w-full flex-col gap-6">
      <ProductsHeader isAdmin={isAdmin} />

      <Suspense fallback={null}>
        <div className="flex items-center gap-3">
          <DataTableSearch placeholder="Item number, description, or UPC..." />
          <DataTableFilter
            options={STATUS_OPTIONS}
            paramName="status"
            defaultValue="active"
            allLabel="All Products"
          />
          <DataTableFilter
            options={typeOptions.map((type) => ({ label: type, value: type }))}
            paramName="type"
            allLabel="All Types"
          />
        </div>
      </Suspense>

      <div className="rounded-lg border">
        <DataTablePagination
          currentPage={page}
          totalPages={totalPages}
          totalCount={totalCount}
          pageSize={PAGE_SIZE}
          label="products"
        />
        <ProductTable
          // A new search, filter or page starts with nothing ticked.
          key={JSON.stringify([filter, page])}
          products={products}
          totalCount={totalCount}
          filter={filter}
          canBulkEdit={isAdmin}
          productTypeOptions={productTypeOptions}
        />
      </div>
    </div>
  );
}
