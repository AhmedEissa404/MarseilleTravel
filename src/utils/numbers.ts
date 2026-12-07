/**
 * Number parsing at the data boundary.
 *
 * Amounts arrive as numbers from Postgres, but also as strings from form inputs,
 * Excel cells, and old localStorage records. `'1200' + 300` is `'1200300'`, so any
 * amount that is not parsed here can silently become a concatenated total.
 */

const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Convert Arabic-Indic digits (٠١٢) and eastern Arabic digits (۰۱۲) to ASCII. */
export function normalizeDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EASTERN_ARABIC_DIGITS.indexOf(d)));
}

/**
 * Parse an amount to a finite number. Handles `'1,200.50'`, `'١٢٠٠'`, `'1 200'`,
 * `'(500)'` (accounting negative), `null`, `''` and `undefined`.
 * Returns 0 when the value is not a number, never NaN.
 */
export function toNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value === null || value === undefined) return 0;

  let text = normalizeDigits(String(value)).trim();
  if (!text) return 0;

  const isParenthesisedNegative = /^\(.*\)$/.test(text);
  // Thousands separators: comma, Arabic thousands separator, spaces, non-breaking space.
  text = text.replace(/[٬,\s\u00A0\u202F]/g, '').replace(/٫/g, '.');
  text = text.replace(/[()]/g, '');

  const match = /-?\d*\.?\d+/.exec(text);
  if (!match) return 0;
  const parsed = parseFloat(match[0]);
  if (!Number.isFinite(parsed)) return 0;
  return isParenthesisedNegative ? -Math.abs(parsed) : parsed;
}

/** Sum a list of amounts, parsing each one first. */
export function sumAmounts<T>(items: T[], pick: (item: T) => unknown): number {
  return items.reduce((total, item) => total + toNumber(pick(item)), 0);
}

/** Round to piastres to avoid float drift in displayed money totals. */
export function roundMoney(value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round((safe + Number.EPSILON) * 100) / 100;
}
