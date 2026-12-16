/**
 * The one definition of a driver expense's money state, shared by the
 * expenses screen, the drivers list, the manager dashboard, reports and the
 * weekly settlement.
 *
 * - Settled ("خالص"): already reimbursed or approved for reimbursement —
 *   `is_paid`, or status `paid`/`approved`. It must never be counted as
 *   still due, or the driver is paid for it twice.
 * - Rejected: decided against; it is neither settled nor due and counts
 *   nowhere, even if a stale `is_paid` flag survived on the row.
 * - Due ("غير خالص"): everything else — `pending`, `unpaid`, a missing
 *   status on an old row, or an unrecognised label. Money the driver spent
 *   does not disappear because its label is unfamiliar.
 */

export interface DriverExpenseStatusLike {
  status?: string | null;
  is_paid?: boolean | null;
}

function normalizedStatus(expense: DriverExpenseStatusLike | null | undefined): string {
  return String(expense?.status ?? '').trim().toLowerCase();
}

export function isDriverExpenseRejected(
  expense: DriverExpenseStatusLike | null | undefined
): boolean {
  return normalizedStatus(expense) === 'rejected';
}

/** Already paid out or approved: closed, never due again. */
export function isDriverExpenseSettled(
  expense: DriverExpenseStatusLike | null | undefined
): boolean {
  if (!expense || isDriverExpenseRejected(expense)) return false;
  const status = normalizedStatus(expense);
  return expense.is_paid === true || status === 'paid' || status === 'approved';
}

/** Still owed to the driver: not settled and not rejected. */
export function isDriverExpenseDue(
  expense: DriverExpenseStatusLike | null | undefined
): boolean {
  if (!expense) return false;
  return !isDriverExpenseRejected(expense) && !isDriverExpenseSettled(expense);
}

/** Sum of the amounts still owed to drivers in a list of expenses. */
export function sumDueDriverExpenses<T extends DriverExpenseStatusLike & { amount?: unknown }>(
  expenses: readonly T[] | null | undefined
): number {
  return (expenses ?? [])
    .filter(isDriverExpenseDue)
    .reduce((sum, e) => {
      const amount = Number(e.amount);
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);
}
