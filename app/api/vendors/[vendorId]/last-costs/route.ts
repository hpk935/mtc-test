import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getLastUnitCosts } from '@/features/vendors/queries';

// GET ?products=12&products=34 → the unit cost last paid this vendor for each
// product, with the PO it was ordered on. Products never ordered are left out.
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ vendorId: string }> },
) {
    try {
        await requireAuth();
    } catch {
        return NextResponse.json(
            { success: false, error: 'Unauthorized' },
            { status: 401 },
        );
    }

    const vendorId = positiveInt((await params).vendorId);
    if (vendorId === null) {
        return NextResponse.json(
            { success: false, error: 'Invalid vendor' },
            { status: 400 },
        );
    }
    const productIds = [
        ...new Set(
            request.nextUrl.searchParams
                .getAll('products')
                .map(positiveInt)
                .filter((id) => id !== null),
        ),
    ];

    const data = await getLastUnitCosts(vendorId, productIds);

    return NextResponse.json({ success: true, data });
}

// Vendor and product ids are Postgres integers; anything else can't match.
const MAX_ID = 2_147_483_647;

function positiveInt(value: string): number | null {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const n = Number(trimmed);
    return n > 0 && n <= MAX_ID ? n : null;
}
