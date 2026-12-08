import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProductForm } from '@/features/products/components/product-form';
import { findProductById } from '@/features/products/queries';
import { getProductTypeOptions } from '@/features/reference-codes/queries';
import { requireAdmin } from '@/lib/auth';
import { parseIdParam } from '@/lib/params';

export default async function NewProductPage({
  searchParams,
}: {
  // `from`: the product being duplicated.
  searchParams: Promise<{ from?: string }>;
}) {
  await requireAdmin();
  const { from } = await searchParams;

  let copyOf;
  if (from !== undefined) {
    const id = parseIdParam(from);
    copyOf = id === null ? undefined : await findProductById(id);
    if (!copyOf) notFound();
  }

  const productTypeOptions = await getProductTypeOptions();

  return (
    <div className="flex w-full flex-col gap-6">
      <Button variant="ghost" size="sm" asChild className="w-fit">
        <Link href="/products">
          <ArrowLeft className="mr-2 size-4" />
          Back to Products
        </Link>
      </Button>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {copyOf ? 'Duplicate Product' : 'New Product'}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {copyOf
            ? `Copied from ${copyOf.itemNumber} — ${copyOf.description}. Enter the new item number and update the description.`
            : 'Add a new product to the catalog'}
        </p>
      </div>
      <ProductForm productTypeOptions={productTypeOptions} copyOf={copyOf} />
    </div>
  );
}
