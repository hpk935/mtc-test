import { eq, inArray } from 'drizzle-orm';
import type { z } from 'zod/v4';
import db from '@/lib/db';
import { validateProductType } from '@/features/reference-codes/service';
import { products, stockAdjustments } from './schema';
import {
    findProductById,
    findProductByItemNumber,
    getMaxProductId,
    productFilterWhere,
} from './queries';
import type {
    BulkUpdateChange,
    BulkUpdateTarget,
    CreateProductInput,
    stockAdjustmentSchema,
    UpdateProductInput,
} from './validation';

function normalizeOptional(value: string | undefined): string | null {
    return value && value.trim() !== '' ? value : null;
}

export async function generateProductId(): Promise<number> {
    const maxExisting = await getMaxProductId();
    return maxExisting + 1;
}

export async function createProductRecord(
    input: CreateProductInput & { productId: number },
) {
    const existingItem = await findProductByItemNumber(input.itemNumber);
    if (existingItem) {
        return {
            success: false as const,
            error: 'A product with this item number already exists.',
        };
    }

    const typeError = await validateProductType(input.productType);
    if (typeError) return { success: false as const, error: typeError };

    await db.insert(products).values({
        productId: input.productId,
        itemNumber: input.itemNumber,
        description: input.description,
        unitSoldBy: input.unitSoldBy,
        minQty: input.minQty,
        maxQty: input.maxQty,
        productType: input.productType,
        dimensionsL: input.dimensionsL,
        dimensionsW: input.dimensionsW,
        dimensionsH: input.dimensionsH,
        cubicFeet: input.cubicFeet,
        caseWeight: input.caseWeight,
        upcNumber: normalizeOptional(input.upcNumber),
        landedCost: input.landedCost,
        minimumPackPrice: input.minimumPackPrice,
        casePrice: input.casePrice,
        qtyInStock: input.qtyInStock,
        qtyCommitted: 0,
        qtyAvailable: input.qtyInStock,
        qtyOnOrder: input.qtyOnOrder,
        nob: input.nob ?? null,
        isDiscontinued: input.isDiscontinued,
        htsCode: normalizeOptional(input.htsCode),
        leadTime: normalizeOptional(input.leadTime),
    });

    return { success: true as const, data: input.productId };
}

export async function updateProductRecord(
    productId: number,
    input: UpdateProductInput,
) {
    const existing = await findProductById(productId);
    if (!existing) {
        return { success: false as const, error: 'Product not found.' };
    }

    // Check for item number uniqueness if it changed
    if (input.itemNumber !== existing.itemNumber) {
        const duplicate = await findProductByItemNumber(input.itemNumber);
        if (duplicate) {
            return {
                success: false as const,
                error: 'A product with this item number already exists.',
            };
        }
    }

    const typeError = await validateProductType(
        input.productType,
        existing.productType,
    );
    if (typeError) return { success: false as const, error: typeError };

    await db
        .update(products)
        .set({
            itemNumber: input.itemNumber,
            description: input.description,
            unitSoldBy: input.unitSoldBy,
            minQty: input.minQty,
            maxQty: input.maxQty,
            productType: input.productType,
            dimensionsL: input.dimensionsL,
            dimensionsW: input.dimensionsW,
            dimensionsH: input.dimensionsH,
            cubicFeet: input.cubicFeet,
            caseWeight: input.caseWeight,
            upcNumber: normalizeOptional(input.upcNumber),
            landedCost: input.landedCost,
            minimumPackPrice: input.minimumPackPrice,
            casePrice: input.casePrice,
            nob: input.nob ?? null,
            isDiscontinued: input.isDiscontinued,
            htsCode: normalizeOptional(input.htsCode),
            leadTime: normalizeOptional(input.leadTime),
            updatedAt: new Date(),
        })
        .where(eq(products.productId, productId));

    return { success: true as const, data: undefined };
}

/** Applies one change to many products, saying how many were changed. */
export async function bulkUpdateProductRecords(
    target: BulkUpdateTarget,
    change: BulkUpdateChange,
) {
    if ('productType' in change) {
        const typeError = await validateProductType(change.productType);
        if (typeError) return { success: false as const, error: typeError };
    }

    const updated = await db
        .update(products)
        .set({ ...change, updatedAt: new Date() })
        .where(
            'productIds' in target
                ? inArray(products.productId, target.productIds)
                : productFilterWhere(target.filter),
        )
        .returning({ productId: products.productId });
    return { success: true as const, data: { updated: updated.length } };
}

/**
 * Sets a product's Qty In Stock to a counted number, with Qty Available
 * following it, and logs the change. Committed and on-order quantities are
 * left to sales and purchase orders.
 */
export async function adjustProductStock(
    productId: number,
    input: z.output<typeof stockAdjustmentSchema>,
    adjustedBy: string,
) {
    return db.transaction(async (tx) => {
        const [product] = await tx
            .select({
                qtyInStock: products.qtyInStock,
                qtyCommitted: products.qtyCommitted,
            })
            .from(products)
            .where(eq(products.productId, productId))
            .for('update');
        if (!product) {
            return { success: false as const, error: 'Product not found.' };
        }
        if (product.qtyInStock === input.qtyInStock) {
            return {
                success: false as const,
                error: `Qty In Stock is already ${product.qtyInStock.toLocaleString()}.`,
            };
        }

        await tx
            .update(products)
            .set({
                qtyInStock: input.qtyInStock,
                qtyAvailable: input.qtyInStock - product.qtyCommitted,
                updatedAt: new Date(),
            })
            .where(eq(products.productId, productId));
        await tx.insert(stockAdjustments).values({
            productId,
            previousQty: product.qtyInStock,
            newQty: input.qtyInStock,
            reason: input.reason,
            adjustedBy,
            // Stamped here, not by the database's clock, which may not be UTC.
            createdAt: new Date(),
        });

        return {
            success: true as const,
            data: { previousQty: product.qtyInStock, newQty: input.qtyInStock },
        };
    });
}
