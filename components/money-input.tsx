'use client';

import { useState, type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import {
  formatMoney,
  isMoneyText,
  parseMoney,
  roundToCents,
} from '@/lib/money';

/**
 * A dollar amount field. Out of focus it shows the amount to the cent, so
 * typing 8.4 and moving on shows $8.40; more decimals than that are rounded
 * to the cent, as the amount is saved. While it has focus it shows what's
 * being typed. Only digits, commas, one decimal point and a leading $ go in.
 */
export function MoneyInput({
  value,
  onValueChange,
  onFocus,
  onBlur,
  ...props
}: Omit<
  ComponentProps<typeof Input>,
  'type' | 'inputMode' | 'value' | 'onChange'
> & {
  /** null for no amount: the field is blank. */
  value: number | null;
  onValueChange: (value: number | null) => void;
}) {
  // What's typed, while the field has focus. It starts as the shown amount,
  // so focusing doesn't change the text (or lose a select() in onFocus).
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      autoComplete="off"
      {...props}
      type="text"
      inputMode="decimal"
      value={draft ?? formatMoney(value)}
      onFocus={(e) => {
        setDraft(formatMoney(value));
        onFocus?.(e);
      }}
      onChange={(e) => {
        const text = e.target.value;
        if (!isMoneyText(text)) return;
        setDraft(text);
        onValueChange(parseMoney(text));
      }}
      onBlur={(e) => {
        setDraft(null);
        if (value !== null && roundToCents(value) !== value) {
          onValueChange(roundToCents(value));
        }
        onBlur?.(e);
      }}
    />
  );
}
