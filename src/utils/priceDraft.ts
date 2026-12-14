/**
 * Parsing for price fields that keep a local text draft while typing.
 *
 * The draft is deliberately not a number: "", "18", "18." and "18.5" are all
 * legitimate intermediate states. Nothing is committed (and therefore nothing
 * is saved or synced) until the caller decides the edit is finished, normally
 * on blur or Enter.
 */
export function parsePriceDraft(raw: string): number | null {
  const normalized = raw
    .trim()
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/٫/g, '.')
    // "1,200" is a thousands separator; "23,75" is a decimal comma.
    .replace(/,(?=\d{3}(?:\D|$))/g, '')
    .replace(/,/g, '.')
    .replace(/\s+/g, '');

  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** The value to commit for a finished draft, or null to keep the saved price. */
export function priceDraftCommit(raw: string, currentValue: number): number | null {
  const parsed = parsePriceDraft(raw);
  if (parsed === null || parsed === currentValue) return null;
  return parsed;
}
