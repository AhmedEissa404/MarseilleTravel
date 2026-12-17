import type { DriverPayment } from '../types';
import { toNumber } from './numbers';

/** An advance stays owed by the driver until it is repaid — either he hands
 * the cash back (toggled «تم السداد») or a weekly settlement deducts it,
 * which marks it repaid. Rows saved before the column existed have no flag
 * and count as not repaid. */
export function isAdvanceOutstanding(payment: DriverPayment): boolean {
  return payment.is_repaid !== true;
}

/** Advances deducted in the week ending `endDate`: every outstanding advance
 * dated up to the end of the week, whenever it was taken — an advance from
 * an earlier week that was never repaid carries over instead of vanishing.
 * When re-viewing an already settled week, the advances that settlement
 * deducted (now marked repaid) still show, so the week keeps its numbers. */
export function advancesDeductedInWeek(
  payments: DriverPayment[],
  driverId: string,
  endDate: string,
  settlementId?: string
): DriverPayment[] {
  return payments
    .filter(
      (p) =>
        p.driver_id === driverId &&
        p.date <= endDate &&
        (isAdvanceOutstanding(p) ||
          (settlementId !== undefined && p.deducted_settlement_id === settlementId))
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function sumAdvances(payments: DriverPayment[]): number {
  return payments.reduce((sum, p) => sum + toNumber(p.amount), 0);
}

export function outstandingAdvancesTotal(
  payments: DriverPayment[],
  driverId: string
): number {
  return sumAdvances(payments.filter((p) => p.driver_id === driverId && isAdvanceOutstanding(p)));
}
