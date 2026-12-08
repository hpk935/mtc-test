import { relations } from 'drizzle-orm';
import {
    boolean,
    index,
    integer,
    numeric,
    pgTable,
    serial,
    timestamp,
    varchar,
} from 'drizzle-orm/pg-core';
import { orderItems } from '@/features/orders/schema';
import { users } from '@/features/users/schema';
import { purchaseOrderItems } from '@/features/vendors/schema';

export const products = pgTable('products', {
    productId: integer('product_id').primaryKey(),
    itemNumber: varchar('item_number', { length: 50 }).notNull().unique(),
    description: varchar('description', { length: 500 }).notNull(),
    cartonNumber: varchar('carton_number', { length: 50 }),
    unitSoldBy: varchar('unit_sold_by', { length: 10 }).notNull(),
    minQty: integer('min_qty').notNull().default(0),
    maxQty: integer('max_qty').notNull().default(0),
    productType: varchar('product_type', { length: 10 }).notNull(),
    dimensionsL: numeric('dimensions_l', { precision: 10, scale: 2 })
        .notNull()
        .default('0'),
    dimensionsW: numeric('dimensions_w', { precision: 10, scale: 2 })
        .notNull()
        .default('0'),
    dimensionsH: numeric('dimensions_h', { precision: 10, scale: 2 })
        .notNull()
        .default('0'),
    cubicFeet: numeric('cubic_feet', { precision: 10, scale: 4 })
        .notNull()
        .default('0'),
    caseWeight: numeric('case_weight', { precision: 10, scale: 2 })
        .notNull()
        .default('0'),
    upcNumber: varchar('upc_number', { length: 50 }),
    landedCost: numeric('landed_cost', { precision: 10, scale: 2 })
        .notNull()
        .default('0'),
    minimumPackPrice: numeric('minimum_pack_price', { precision: 10, scale: 2 })
        .notNull()
        .default('0'),
    casePrice: numeric('case_price', { precision: 10, scale: 2 })
        .notNull()
        .default('0'),
    qtyInStock: integer('qty_in_stock').notNull().default(0),
    qtyCommitted: integer('qty_committed').notNull().default(0),
    qtyAvailable: integer('qty_available').notNull().default(0),
    qtyOnOrder: integer('qty_on_order').notNull().default(0),
    nob: integer('nob'),
    isDiscontinued: boolean('is_discontinued').notNull().default(false),
    htsCode: varchar('hts_code', { length: 20 }),
    leadTime: varchar('lead_time', { length: 50 }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const productsRelations = relations(products, ({ many }) => ({
    orderItems: many(orderItems),
    purchaseOrderItems: many(purchaseOrderItems),
    stockAdjustments: many(stockAdjustments),
}));

/**
 * Each time someone set a product's Qty In Stock by hand, outside purchase
 * order receipts and invoices: what it was, what it became, and why.
 */
export const stockAdjustments = pgTable(
    'stock_adjustments',
    {
        id: serial('id').primaryKey(),
        productId: integer('product_id')
            .notNull()
            .references(() => products.productId),
        previousQty: integer('previous_qty').notNull(),
        newQty: integer('new_qty').notNull(),
        reason: varchar('reason', { length: 500 }).notNull(),
        adjustedBy: varchar('adjusted_by', { length: 10 }).references(
            () => users.employeeId,
        ),
        createdAt: timestamp('created_at').defaultNow().notNull(),
    },
    (t) => [index('stock_adjustments_product_id_idx').on(t.productId)],
);

export const stockAdjustmentsRelations = relations(
    stockAdjustments,
    ({ one }) => ({
        product: one(products, {
            fields: [stockAdjustments.productId],
            references: [products.productId],
        }),
        adjustedByUser: one(users, {
            fields: [stockAdjustments.adjustedBy],
            references: [users.employeeId],
        }),
    }),
);
