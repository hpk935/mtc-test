// scripts/create-admin.ts: create the first admin on a database that already
// has users (the legacy employee import leaves nobody who can sign in).
//
//   npx tsx scripts/create-admin.ts --db local --email admin@mtc.com --password <temp>
//   npx tsx scripts/create-admin.ts --db prod  --email admin@mtc.com --password <temp>
//
// --db local writes to DATABASE_URL in .env.development.local (what `next dev`
// uses); --db prod to DATABASE_URL in .env.local (the live site's database).
// Employee ID defaults to ADMIN (E01 and up are legacy employees). An existing
// ADMIN is left alone unless --reset-password is given. Change the temporary
// password after the first sign-in (Users > ADMIN > reset password).
import path from 'node:path';
import { parseArgs } from 'node:util';

const ENV_FILES = {
    local: '.env.development.local',
    prod: '.env.local',
} as const;

async function main() {
    const { values } = parseArgs({
        options: {
            db: { type: 'string' },
            email: { type: 'string' },
            password: { type: 'string' },
            'employee-id': { type: 'string', default: 'ADMIN' },
            'first-name': { type: 'string', default: 'Admin' },
            'last-name': { type: 'string', default: 'User' },
            'reset-password': { type: 'boolean', default: false },
        },
    });

    const target = values.db as keyof typeof ENV_FILES | undefined;
    if (!target || !(target in ENV_FILES)) {
        throw new Error('Pass --db local or --db prod.');
    }
    const password = values.password ?? process.env.ADMIN_PASSWORD;
    if (!values.email || !password) {
        throw new Error('Pass --email and --password (or set ADMIN_PASSWORD).');
    }
    if (password.length < 8) {
        throw new Error('The password must be at least 8 characters.');
    }

    // Only the chosen file decides the database.
    delete process.env.DATABASE_URL;
    process.loadEnvFile(path.join(process.cwd(), ENV_FILES[target]));
    if (!process.env.DATABASE_URL) {
        throw new Error(`DATABASE_URL is not set in ${ENV_FILES[target]}.`);
    }
    const url = new URL(process.env.DATABASE_URL);
    console.log(
        `Database: ${target} (${url.hostname}${url.pathname}, from ${ENV_FILES[target]})`,
    );

    const { createAdminAccount } = await import(
        '../features/users/admin-account'
    );
    const result = await createAdminAccount({
        employeeId: values['employee-id']!,
        email: values.email,
        password,
        firstName: values['first-name']!,
        lastName: values['last-name']!,
        resetPassword: values['reset-password'],
    });
    if (!result.success) throw new Error(result.error);

    console.log(
        result.data.created
            ? `Created admin ${values['employee-id']} (${values.email.toLowerCase()}).`
            : `Reset the password of ${values['employee-id']} and made it an active admin.`,
    );
    console.log('Sign in, then replace the temporary password (Users > ADMIN > reset password).');
}

main().then(
    () => process.exit(0),
    (err) => {
        console.error(err instanceof Error ? err.message : err);
        process.exit(1);
    },
);
