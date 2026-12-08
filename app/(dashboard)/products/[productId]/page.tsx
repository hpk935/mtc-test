import { notFound } from 'next/navigation';
import { parseIdParam } from '@/lib/params';
import Link from 'next/link';
import { ArrowLeft, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  findProductById,
  getStockAdjustments,
} from '@/features/products/queries';
import { ProductForm } from '@/features/products/components/product-form';
import { StockAdjustments } from '@/features/products/components/stock-adjustments';
import { getProductTypeOptions } from '@/features/reference-codes/queries';
import { requirePermission } from '@/lib/auth';

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const session = await requirePermission('products:view');
  const { productId } = await params;
  const id = parseIdParam(productId);
  if (id === null) notFound();

  const product = await findProductById(id);

  if (!product) {
    notFound();
  }

  const [productTypeOptions, adjustments] = await Promise.all([
    getProductTypeOptions(product.productType),
    getStockAdjustments(product.productId),
  ]);
  const isAdmin = session.role === 'admin';

  return (
    <div className="flex w-full flex-col gap-6">
      <Button variant="ghost" size="sm" asChild className="w-fit">
        <Link href="/products">
          <ArrowLeft className="mr-2 size-4" />
          Back to Products
        </Link>
      </Button>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {product.description}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Product {product.itemNumber}
          </p>
        </div>
        {isAdmin && (
          <Button variant="outline" asChild>
            <Link href={`/products/new?from=${product.productId}`}>
              <Copy className="mr-2 size-4" />
              Duplicate
            </Link>
          </Button>
        )}
      </div>
      <ProductForm
        product={product}
        mode="edit"
        readOnly={!isAdmin}
        productTypeOptions={productTypeOptions}
        stockAdjustments={
          <StockAdjustments
            productId={product.productId}
            qtyInStock={product.qtyInStock}
            qtyCommitted={product.qtyCommitted}
            adjustments={adjustments}
            canAdjust={isAdmin}
          />
        }
      />
    </div>
  );
}
