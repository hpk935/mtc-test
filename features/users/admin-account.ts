// The first admin on a database that already has users (the legacy employee
// import leaves none who can sign in). Run from scripts/create-admin.ts.
import { eq } from 'drizzle-orm';
import db from '@/lib/db';
import { hashPassword } from '@/features/auth/service';
import { findUserByEmail } from './queries';
import { users } from './schema';
import type { ActionResult } from '@/types';

export type AdminAccountInput = {
    employeeId: string;
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    /** When the employee already exists: give it this password, make it an
     * active admin. Otherwise an existing employee is left alone. */
    resetPassword?: boolean;
};

export async function createAdminAccount(
    input: AdminAccountInput,
): Promise<ActionResult<{ created: boolean }>> {
    const email = input.email.trim().toLowerCase();

    const owner = await findUserByEmail(email);
    if (owner && owner.employeeId !== input.employeeId) {
        return {
            success: false,
            error: `${email} already belongs to employee ${owner.employeeId}.`,
        };
    }

    const [existing] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.employeeId, input.employeeId))
        .limit(1);
    const passwordHash = await hashPassword(input.password);

    if (existing) {
        if (!input.resetPassword) {
            return {
                success: false,
                error: `Employee ${input.employeeId} already exists. Pass --reset-password to give it this password.`,
            };
        }
        await db
            .update(users)
            .set({
                email,
                passwordHash,
                role: 'admin',
                isActive: true,
                updatedAt: new Date(),
            })
            .where(eq(users.id, existing.id));
        return { success: true, data: { created: false } };
    }

    await db.insert(users).values({
        employeeId: input.employeeId,
        email,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        role: 'admin',
        isActive: true,
    });
    return { success: true, data: { created: true } };
}
