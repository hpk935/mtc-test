export const USER_ROLES = ['admin', 'employee'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const PERMISSIONS = [
    'orders:view',
    'invoices:view',
    'products:view',
    'customers:view',
    'reports:view',
    'users:view',
    'vendors:view',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_LABEL: Record<UserRole, string> = {
    admin: 'Admin',
    employee: 'Employee',
};

/**
 * Default permissions by role.
 * Admins get all permissions. Employees get a basic set.
 */
export const DEFAULT_PERMISSIONS: Record<UserRole, Permission[]> = {
    admin: [...PERMISSIONS],
    employee: ['invoices:view', 'products:view'],
};

/**
 * The permissions a user starts with for a role: their own saved set when the
 * role is the one they're saved with (so switching role away and back loses
 * nothing), otherwise the role's defaults. An empty saved set (legacy record)
 * also falls back to the defaults.
 */
export function startingPermissions(
    role: UserRole,
    saved?: { role: UserRole; permissions: readonly Permission[] | null },
): Permission[] {
    if (saved && saved.role === role && saved.permissions?.length) {
        return [...saved.permissions];
    }
    return [...DEFAULT_PERMISSIONS[role]];
}

/**
 * The per-user permissions UI is hidden while only admins use the app (no
 * employee accounts). Permission checks and stored data are untouched; flip
 * this to true to bring the checkboxes and detail card back.
 */
export const SHOW_PERMISSIONS_UI = false;
