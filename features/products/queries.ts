import { ilike, or, and, count, asc, desc, eq, ne, sql } from 'drizzle-orm';
import db from '@/lib/db';
import { users } from '@/features/users/schema';
import { products, stockAdjustments } from './schema';
import type { ProductFilter } from './product-filter';

const PAGE_SIZE_DEFAULT = 20;

/** Which products the products list shows for a filter. */
export function productFilterWhere({
    search,
    discontinued,
    productType,
}: ProductFilter) {
    const conditions = [];

    if (discontinued !== undefined) {
        conditions.push(eq(products.isDiscontinued, discontinued));
    }

    if (productType) {
        conditions.push(eq(products.productType, productType));
    }

    if (search) {
        // % and _ are searched for as typed, not as wildcards: "100%" finds
        // 100%, and "%" alone can't match the whole catalog.
        const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
        conditions.push(
            or(
                ilike(products.itemNumber, pattern),
                ilike(products.description, pattern),
                ilike(products.upcNumber, pattern),
            )!,
        );
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function getProducts({
    page = 1,
    pageSize = PAGE_SIZE_DEFAULT,
    ...filter
}: ProductFilter & {
    page?: number;
    pageSize?: number;
} = {}) {
    const offset = (page - 1) * pageSize;
    const whereClause = productFilterWhere(filter);

    const [data, [{ total }]] = await Promise.all([
        db
            .select({
                productId: products.productId,
                itemNumber: products.itemNumber,
                description: products.description,
                productType: products.productType,
                casePrice: products.casePrice,
                minimumPackPrice: products.minimumPackPrice,
                landedCost: products.landedCost,
                caseWeight: products.caseWeight,
                maxQty: products.maxQty,
                qtyInStock: products.qtyInStock,
                qtyAvailable: products.qtyAvailable,
                isDiscontinued: products.isDiscontinued,
            })
            .from(products)
            .where(whereClause)
            .orderBy(asc(products.itemNumber))
            .limit(pageSize)
            .offset(offset),
        db.select({ total: count() }).from(products).where(whereClause),
    ]);

    return {
        products: data,
        totalCount: total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
    };
}

/** Every product type in use, for filtering the products list by type. */
export async function getProductTypesInUse(): Promise<string[]> {
    const rows = await db
        .selectDistinct({ productType: products.productType })
        .from(products)
        .where(ne(products.productType, ''))
        .orderBy(asc(products.productType));
    return rows.map((r) => r.productType);
}

export type ProductListItem = Awaited<
    ReturnType<typeof getProducts>
>['products'][number];

export async function findProductById(productId: number) {
    const [product] = await db
        .select()
        .from(products)
        .where(eq(products.productId, productId))
        .limit(1);
    return product ?? null;
}

export async function findProductByItemNumber(itemNumber: string) {
    const [product] = await db
        .select()
        .from(products)
        .where(eq(products.itemNumber, itemNumber))
        .limit(1);
    return product ?? null;
}

export async function getMaxProductId(): Promise<number> {
    const [result] = await db
        .select({
            maxId: sql<number>`coalesce(max(${products.productId}), 0)`,
        })
        .from(products);
    return result?.maxId ?? 0;
}

/** A product's manual stock changes, newest first. */
export async function getStockAdjustments(productId: number) {
    return db
        .select({
            id: stockAdjustments.id,
            previousQty: stockAdjustments.previousQty,
            newQty: stockAdjustments.newQty,
            reason: stockAdjustments.reason,
            // The person's name, or their employee ID if no user has it.
            adjustedBy: sql<
                string | null
            >`coalesce(${users.firstName} || ' ' || ${users.lastName}, ${stockAdjustments.adjustedBy})`,
            createdAt: stockAdjustments.createdAt,
        })
        .from(stockAdjustments)
        .leftJoin(users, eq(users.employeeId, stockAdjustments.adjustedBy))
        .where(eq(stockAdjustments.productId, productId))
        .orderBy(desc(stockAdjustments.createdAt), desc(stockAdjustments.id));
}

export type StockAdjustment = Awaited<
    ReturnType<typeof getStockAdjustments>
>[number];
