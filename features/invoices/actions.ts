'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import {
    updateInvoiceStatusSchema,
    applyPaymentSchema,
    applyCreditSchema,
} from './validation';
import {
    updateInvoiceStatusRecord,
    applyPaymentRecord,
    applyCreditRecord,
} from './service';
import type { ActionResult } from '@/types';

export async function updateInvoiceStatus(
    invoiceNumber: string,
    newStatus: string,
): Promise<ActionResult> {
    await requireAdmin();

    const parsed = updateInvoiceStatusSchema.safeParse({
        invoiceNumber,
        status: newStatus,
    });

    if (!parsed.success) {
        const firstError = parsed.error.issues[0]?.message;
        return {
            success: false,
            error: firstError ?? 'Invalid status.',
        };
    }

    const result = await updateInvoiceStatusRecord(
        parsed.data.invoiceNumber,
        parsed.data.status,
    );

    if (result.success) {
        revalidatePath(`/invoices/${invoiceNumber}`);
        revalidatePath('/invoices');
    }

    return result;
}

export async function applyPayment(
    invoiceNumber: string,
    paymentAmount: string,
    paymentDate: string,
    paymentMethod: string,
    paymentRef?: string,
): Promise<ActionResult> {
    await requireAdmin();

    const parsed = applyPaymentSchema.safeParse({
        invoiceNumber,
        paymentAmount,
        paymentDate,
        paymentMethod,
        paymentRef,
    });

    if (!parsed.success) {
        const firstError = parsed.error.issues[0]?.message;
        return {
            success: false,
            error: firstError ?? 'Invalid payment data.',
        };
    }

    const result = await applyPaymentRecord(
        parsed.data.invoiceNumber,
        parseFloat(parsed.data.paymentAmount),
        parsed.data.paymentDate,
        parsed.data.paymentMethod,
        parsed.data.paymentRef,
    );

    if (result.success) {
        revalidatePath(`/invoices/${invoiceNumber}`);
        revalidatePath('/invoices');
    }

    return result;
}

export async function applyCredit(
    invoiceNumber: string,
    creditAmount: string,
): Promise<ActionResult> {
    await requireAdmin();

    const parsed = applyCreditSchema.safeParse({
        invoiceNumber,
        creditAmount,
    });

    if (!parsed.success) {
        const firstError = parsed.error.issues[0]?.message;
        return {
            success: false,
            error: firstError ?? 'Invalid credit data.',
        };
    }

    const result = await applyCreditRecord(
        parsed.data.invoiceNumber,
        parseFloat(parsed.data.creditAmount),
    );

    if (result.success) {
        // The overpaid invoices the credit came from changed too.
        revalidatePath('/invoices', 'layout');
        revalidatePath('/customers', 'layout');
    }

    return result;
}
