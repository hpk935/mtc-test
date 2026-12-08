'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import {
    bulkUpdateSchema,
    createProductSchema,
    stockAdjustmentSchema,
    updateProductSchema,
} from './validation';
import type {
    BulkUpdateChange,
    BulkUpdateTarget,
    StockAdjustmentInput,
} from './validation';
import {
    adjustProductStock,
    bulkUpdateProductRecords,
    createProductRecord,
    generateProductId,
    updateProductRecord,
} from './service';
import type { ActionResult } from '@/types';

export async function createProduct(
    _prevState: ActionResult,
    formData: FormData,
): Promise<ActionResult> {
    await requireAdmin();

    const raw = Object.fromEntries(formData);
    const parsed = createProductSchema.safeParse(raw);

    if (!parsed.success) {
        const firstError = parsed.error.issues[0]?.message;
        return {
            success: false,
            error: firstError ?? 'Please check all fields and try again.',
        };
    }

    const productId = await generateProductId();

    const result = await createProductRecord({
        ...parsed.data,
        productId,
    });

    if (!result.success) {
        return result;
    }

    redirect('/products');
}

export async function updateProduct(
    _prevState: ActionResult,
    formData: FormData,
): Promise<ActionResult> {
    await requireAdmin();

    const productId = Number(formData.get('productId'));
    if (!productId) {
        return { success: false, error: 'Product ID is required.' };
    }

    const raw = Object.fromEntries(formData);
    const parsed = updateProductSchema.safeParse(raw);

    if (!parsed.success) {
        const firstError = parsed.error.issues[0]?.message;
        return {
            success: false,
            error: firstError ?? 'Please check all fields and try again.',
        };
    }

    const result = await updateProductRecord(productId, parsed.data);
    if (!result.success) {
        return result;
    }

    revalidatePath(`/products/${productId}`);
    revalidatePath('/products');

    return { success: true, data: undefined };
}

/**
 * Applies one change (discontinue, reactivate, or a new product type) to many
 * products at once from the products list.
 */
export async function bulkUpdateProducts(
    target: BulkUpdateTarget,
    change: BulkUpdateChange,
): Promise<ActionResult<{ updated: number }>> {
    await requireAdmin();

    const parsed = bulkUpdateSchema.safeParse({ target, change });
    if (!parsed.success) {
        return {
            success: false,
            error:
                parsed.error.issues[0]?.message ??
                'Please check the selection and try again.',
        };
    }

    const result = await bulkUpdateProductRecords(
        parsed.data.target,
        parsed.data.change,
    );
    if (result.success) revalidatePath('/products');
    return result;
}

/**
 * Sets a product's Qty In Stock by hand, for counts and corrections that no
 * purchase order or invoice explains, and logs why.
 */
export async function adjustStock(
    productId: number,
    input: StockAdjustmentInput,
): Promise<ActionResult<{ previousQty: number; newQty: number }>> {
    const session = await requireAdmin();

    const parsed = stockAdjustmentSchema.safeParse(input);
    if (!parsed.success) {
        return {
            success: false,
            error:
                parsed.error.issues[0]?.message ??
                'Please check the count and reason.',
        };
    }

    const result = await adjustProductStock(
        productId,
        parsed.data,
        session.employeeId,
    );
    if (result.success) {
        revalidatePath(`/products/${productId}`);
        revalidatePath('/products');
    }
    return result;
}
