'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import {
    updateInvoiceStatusSchema,
    applyPaymentSchema,
    applyCreditSchema,
    receivePaymentSchema,
    type ReceivePaymentInput,
} from './validation';
import {
    updateInvoiceStatusRecord,
    applyPaymentRecord,
    applyCreditRecord,
    receivePaymentRecord,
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

/** One payment (say, a check) spread across several of a customer's invoices. */
export async function receivePayment(
    input: ReceivePaymentInput,
): Promise<ActionResult> {
    await requireAdmin();

    const parsed = receivePaymentSchema.safeParse(input);
    if (!parsed.success) {
        const firstError = parsed.error.issues[0]?.message;
        return {
            success: false,
            error: firstError ?? 'Invalid payment data.',
        };
    }

    const { paymentAmount, lines, ...receipt } = parsed.data;
    const result = await receivePaymentRecord({
        ...receipt,
        paymentAmount: parseFloat(paymentAmount),
        lines: lines.map((l) => ({
            invoiceNumber: l.invoiceNumber,
            amount: parseFloat(l.amount || '0'),
        })),
    });

    if (result.success) {
        // Every invoice paid, and the customer's page with its payment
        // history and credit.
        revalidatePath('/invoices', 'layout');
        revalidatePath('/customers', 'layout');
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
