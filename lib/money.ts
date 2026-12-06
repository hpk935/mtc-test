/**
 * Dollar amounts typed into a money field (components/money-input.tsx).
 * Leaving the field shows the amount to the cent, as it's saved: 8.4 shows
 * as $8.40.
 */
import { formatCurrency } from '@/lib/utils';

// What can be typed: digits (commas allowed, as in $1,234.50), one decimal
// point and a leading $. Nothing else goes in, minus signs included.
const MONEY_TEXT = /^\$?[\d,]*(\.\d*)?$/;

/** Whether text can go into a money field, as typed or pasted. */
export function isMoneyText(text: string): boolean {
    return MONEY_TEXT.test(text.trim());
}

/** The amount in typed text: null while there's no number yet ("", "$", "."). */
export function parseMoney(text: string): number | null {
    const digits = text.replace(/[\s$,]/g, '');
    if (digits === '' || digits === '.') return null;
    const value = Number(digits);
    return Number.isFinite(value) ? value : null;
}

/** An amount as a money field shows it: "$8.40", or blank for none. */
export function formatMoney(value: number | null): string {
    return value === null ? '' : formatCurrency(value);
}

/**
 * An amount rounded to the cent, half up, as the database's 2-decimal
 * columns store it. Rounds the decimal digits, not the binary number:
 * 8.675 is 8.67499… in binary, and Math.round(8.675 * 100) gives 8.67.
 */
export function roundToCents(value: number): number {
    const text = String(value);
    // Very large or tiny numbers print in exponent form; no cents to round.
    if (text.includes('e')) return Math.round(value * 100) / 100;
    return Number(`${Math.round(Number(`${text}e2`))}e-2`);
}
