/**
 * What the products list is narrowed to. Bulk edits of "all matching"
 * products use the same filter, so they change exactly what the list shows.
 */
export interface ProductFilter {
    search?: string;
    /** Active (false), discontinued (true), or either (undefined). */
    discontinued?: boolean;
    productType?: string;
}

/**
 * Whether a bulk edit may cover every product the list's filter matches.
 * With no search and no product type that is every active product, every
 * discontinued one, or the whole catalog, so only ticked products can be.
 */
export function canSelectAllMatching(filter: ProductFilter): boolean {
    return !!filter.search?.trim() || !!filter.productType;
}
