/**
 * Local calendar-day helpers.
 *
 * `new Date().toISOString()` returns a UTC string, so in Egypt (UTC+2) anything
 * between midnight and 02:00 gives *yesterday's* date. Every date this app stores
 * (operation date, expense date, settlement week start/end, payout
 * date) is a local calendar day, so date strings must be built here, never with
 * toISOString().
 */

/** Today (or the given instant) as `YYYY-MM-DD` in the device's local timezone. */
export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parse `YYYY-MM-DD` as local midnight (not UTC midnight). */
export function parseLocalDate(value?: string | null): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) {
    const fallback = new Date(value);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Add (or subtract) whole days to a `YYYY-MM-DD` string, staying in local time. */
export function addDaysToDateString(value: string, days: number): string {
  const base = parseLocalDate(value);
  if (!base) return value;
  base.setDate(base.getDate() + days);
  return toLocalDateString(base);
}

/** A month as `YYYY-MM` in the device's local timezone (for `<input type="month">`). */
export function toLocalMonthString(date: Date = new Date()): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${m}`;
}

/** First and last calendar day of a `YYYY-MM` month, or null when invalid. */
export function monthDateRange(month: string): { startDate: string; endDate: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) return null;
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return {
    startDate: `${match[1]}-${match[2]}-01`,
    endDate: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, '0')}`,
  };
}
