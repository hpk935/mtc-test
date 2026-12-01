import { ilike, or, and, count, asc, eq, sql, type SQL } from 'drizzle-orm';
import db from '@/lib/db';
import { customers, shipToAddresses } from './schema';
import { users } from '@/features/users/schema';
import type { AccountStatus } from './constants';

const PAGE_SIZE_DEFAULT = 20;

// A number needs this many digits before it is compared to phone and fax, so
// "99" in "99 CENTS" doesn't match every phone containing 99.
const MIN_PHONE_DIGITS = 3;

const PHONE_SHAPED = /^[\d()+.-]+$/;

function escapeLike(value: string) {
    return value.replace(/[\\%_]/g, '\\$&');
}

// Phone or fax matches typed digits when it contains them ("650 343"), or
// when they end with it: the number typed with a country code, as in
// "+1 650 343 6853" for a stored 6503436853. Only a stored number of 7+
// digits (the shortest the app accepts) counts for that, so "N/A" or an
// empty fax doesn't match everything.
function phoneMatches(digits: string): SQL {
    return or(
        ...[customers.mainPhone, customers.faxNumber].map((column) => {
            const stored = sql`regexp_replace(coalesce(${column}, ''), '\\D', '', 'g')`;
            return sql`(${stored} like ${`%${digits}%`} or (length(${stored}) >= 7 and ${digits} like ('%' || ${stored})))`;
        }),
    )!;
}

// Every word must match some field, so "reno 89502" narrows to Reno
// customers in that zip. Phones are compared digits-only on both sides, since
// they are stored as digits (legacy rows may still be formatted) and typed
// any way: "(650) 343-6853", "650-343-6853" and "6503436853" all match. A
// search that is all phone number is also matched as one number, so a
// country code like "+1 650 343 6853" or "+44 20 7946 0958" doesn't stop it.
function customerSearchCondition(search: string): SQL | undefined {
    const words = search
        .trim()
        .split(/\s+/)
        .filter((word) => /[\p{L}\p{N}]/u.test(word));
    if (words.length === 0) return undefined;

    const byWord = and(
        ...words.map((word) => {
            const pattern = `%${escapeLike(word)}%`;
            const fields: SQL[] = [
                ilike(customers.customerName, pattern),
                ilike(customers.customerNumber, pattern),
                ilike(customers.primaryContactName, pattern),
                ilike(customers.mainEmail, pattern),
                ilike(customers.billingAddress1, pattern),
                ilike(customers.billingAddress2, pattern),
                ilike(customers.billingCity, pattern),
                ilike(customers.billingPostalCode, pattern),
                // State codes match whole, so "c" doesn't pull in CA, CT, NC…
                ilike(customers.billingStateCode, escapeLike(word)),
            ];
            const digits = word.replace(/\D/g, '');
            if (PHONE_SHAPED.test(word) && digits.length >= MIN_PHONE_DIGITS) {
                fields.push(phoneMatches(digits));
            }
            return or(...fields)!;
        }),
    )!;

    const allDigits = search.replace(/\D/g, '');
    const isOnePhoneNumber =
        words.length > 1 &&
        words.every((word) => PHONE_SHAPED.test(word)) &&
        allDigits.length >= MIN_PHONE_DIGITS;
    return isOnePhoneNumber ? or(byWord, phoneMatches(allDigits)) : byWord;
}

// Best matches first: the exact customer #, then names starting with the
// search, then any name or # containing it, then matches on other fields.
// The pickers built on this show only a few rows, and a customer named Reno
// shouldn't be pushed off them by customers who are merely in Reno.
function searchRank(search: string): SQL {
    const term = escapeLike(search.trim());
    return sql`case
        when ${customers.customerNumber} ilike ${term} then 0
        when ${customers.customerName} ilike ${`${term}%`} then 1
        when ${customers.customerName} ilike ${`%${term}%`}
            or ${customers.customerNumber} ilike ${`%${term}%`} then 2
        else 3
    end`;
}

export async function getCustomers({
    search,
    status,
    page = 1,
    pageSize = PAGE_SIZE_DEFAULT,
}: {
    search?: string;
    status?: AccountStatus;
    page?: number;
    pageSize?: number;
} = {}) {
    const offset = (page - 1) * pageSize;

    const conditions = [];

    if (status) {
        conditions.push(eq(customers.accountStatus, status));
    }

    const searchCondition = search ? customerSearchCondition(search) : undefined;
    if (searchCondition) {
        conditions.push(searchCondition);
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [data, [{ total }]] = await Promise.all([
        db
            .select({
                customerNumber: customers.customerNumber,
                customerName: customers.customerName,
                primaryContactName: customers.primaryContactName,
                mainEmail: customers.mainEmail,
                mainPhone: customers.mainPhone,
                billingCity: customers.billingCity,
                billingStateCode: customers.billingStateCode,
                accountStatus: customers.accountStatus,
            })
            .from(customers)
            .where(whereClause)
            .orderBy(
                ...(search && searchCondition ? [searchRank(search)] : []),
                asc(customers.customerName),
                // Names repeat; a unique last key keeps pages from overlapping.
                asc(customers.customerNumber),
            )
            .limit(pageSize)
            .offset(offset),
        db.select({ total: count() }).from(customers).where(whereClause),
    ]);

    return {
        customers: data,
        totalCount: total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
    };
}

export type CustomerListItem = Awaited<
    ReturnType<typeof getCustomers>
>['customers'][number];

export async function getSalespersons() {
    return db
        .select({
            employeeId: users.employeeId,
            firstName: users.firstName,
            lastName: users.lastName,
        })
        .from(users)
        .where(eq(users.isActive, true))
        .orderBy(asc(users.lastName), asc(users.firstName));
}

export async function findCustomerByNumber(customerNumber: string) {
    const [customer] = await db
        .select()
        .from(customers)
        .where(eq(customers.customerNumber, customerNumber))
        .limit(1);
    return customer ?? null;
}

export async function getShipToAddresses(
    customerNumber: string,
    options?: {
        search?: string;
        limit?: number;
        offset?: number;
        favoritesOnly?: boolean;
    },
) {
    const conditions = [eq(shipToAddresses.customerNumber, customerNumber)];

    if (options?.search && options.search.trim().length > 0) {
        const term = `%${options.search.trim()}%`;
        conditions.push(
            or(
                ilike(shipToAddresses.locationName, term),
                ilike(shipToAddresses.address1, term),
                ilike(shipToAddresses.city, term),
                ilike(shipToAddresses.stateCode, term),
                ilike(shipToAddresses.postalCode, term),
            )!,
        );
    }

    if (options?.favoritesOnly) {
        conditions.push(eq(shipToAddresses.isFavorite, true));
    }

    const where = and(...conditions);

    let query = db
        .select()
        .from(shipToAddresses)
        .where(where)
        .orderBy(
            sql`${shipToAddresses.isFavorite} desc`,
            asc(shipToAddresses.locationName),
        );

    if (options?.limit) {
        query = query.limit(options.limit) as typeof query;
    }
    if (options?.offset) {
        query = query.offset(options.offset) as typeof query;
    }

    const [rows, [countResult]] = await Promise.all([
        query,
        db.select({ total: count() }).from(shipToAddresses).where(where),
    ]);

    return { rows, filteredTotal: countResult?.total ?? 0 };
}

export async function countShipToAddresses(
    customerNumber: string,
): Promise<number> {
    const [result] = await db
        .select({ total: count() })
        .from(shipToAddresses)
        .where(eq(shipToAddresses.customerNumber, customerNumber));
    return result?.total ?? 0;
}

export async function findShipToAddress(shipToId: string) {
    const [address] = await db
        .select()
        .from(shipToAddresses)
        .where(eq(shipToAddresses.shipToId, shipToId))
        .limit(1);
    return address ?? null;
}

export async function getMaxNumericCustomerNumber(): Promise<number> {
    const [result] = await db
        .select({
            maxNum: sql<number>`max(cast(substring(${customers.customerNumber} from 2) as integer))`,
        })
        .from(customers)
        .where(sql`${customers.customerNumber} ~ '^c[0-9]+$'`);
    return result?.maxNum ?? 0;
}

export async function getMaxShipToId(): Promise<number> {
    const [result] = await db
        .select({
            maxNum: sql<number>`max(cast(substring(${shipToAddresses.shipToId} from 3) as integer))`,
        })
        .from(shipToAddresses)
        .where(sql`${shipToAddresses.shipToId} ~ '^ST[0-9]+$'`);
    return result?.maxNum ?? 0;
}
