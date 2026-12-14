// Per-vehicle net-profit split divisor used by Reports (screen + print).
// Every vehicle can be split by 2; only الجيوشي 1 / الجيوشي 2 can also be
// split by 3, at Ahmed's request. The two options are mutually exclusive.

export type SplitDivisor = 2 | 3;

/**
 * Normalizes a vehicle name for matching: Arabic-Indic and Eastern Arabic
 * digits become Western digits, diacritics/tatweel are dropped, ى becomes ي,
 * and all spacing/punctuation is removed.
 * «الجيوشي ١» / «الجيوشي1» / «الجيوشى - 1» all become «الجيوشي1».
 */
export function normalizeVehicleNameForSplit(name: string | null | undefined): string {
  return String(name ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/ى/g, 'ي')
    .replace(/[\s\-_./\\()[\]{}]+/g, '')
    .trim();
}

/** True only for الجيوشي 1 and الجيوشي 2 (any digit/spacing variant). */
export function canDivideByThree(vehicleName: string | null | undefined): boolean {
  return /^(?:ال)?جيوشي[12]$/.test(normalizeVehicleNameForSplit(vehicleName));
}

/**
 * Next divisor after toggling a ÷2 / ÷3 checkbox. Checking one divisor
 * replaces the other (mutually exclusive); unchecking the active divisor
 * clears the split back to the full amount.
 */
export function nextSplitDivisor(
  current: SplitDivisor | undefined,
  divisor: SplitDivisor,
  checked: boolean,
): SplitDivisor | undefined {
  if (checked) return divisor;
  return current === divisor ? undefined : current;
}
