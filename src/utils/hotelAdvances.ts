// Hotel driver advances (سلف) allocation.
//
// Model: advances are a FIFO pool per worker + hotel, consumed once.
// Periods are walked oldest first; an advance joins the pool only for a
// period ending on/after the advance date, so a later advance is never
// deducted from an earlier closed period. Each period consumes at most
// its gross total, and whatever is left carries to the next period.
//
// A paid period locks in what was actually deducted when it was paid
// (its stored advances_amount), capped by its gross and by the pool
// still available at that point. The pool cap is what repairs legacy
// rows where the payout path stored ALL historical advances on every
// period: the same advance cannot be consumed twice. Paid periods from
// paths that deducted nothing (stored 0/undefined, paid in full) consume
// nothing, so their advances carry forward instead of vanishing.
//
// Every screen/path (rows, metrics, print, payout modal, paid checkbox,
// vacation) must read allocation from here so they always agree. To
// price paying a period now, call with that period overridden to
// status 'pending', its new gross, and effectiveEndDate = pay date;
// that also frees its previously locked consumption when re-paying.

export interface HotelAdvancePeriodInput {
  id: string;
  worker_name: string;
  hotel_name: string;
  start_date: string;
  /** Payout date for paid periods, vacation stop / today for open ones. */
  effectiveEndDate: string;
  status: string;
  grossTotal: number;
  advances_amount?: number;
}

export interface HotelAdvanceInput {
  worker_name: string;
  hotel_name: string;
  date: string;
  amount: number;
  /** Repaid advances drop out of the account: never allocated or shown. */
  is_repaid?: boolean;
}

export interface HotelAdvanceAllocation {
  allocated: number;
  gross: number;
  net: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function hotelAdvanceKey(workerName: string, hotelName: string): string {
  return `${(workerName || '').trim().toLowerCase()}|${(hotelName || '').trim().toLowerCase()}`;
}

export function allocateHotelAdvances(
  periods: HotelAdvancePeriodInput[],
  advances: HotelAdvanceInput[]
): {
  byPeriodId: Map<string, HotelAdvanceAllocation>;
  /** Advance money not yet consumed, per hotelAdvanceKey(worker, hotel). */
  unallocatedByWorker: Map<string, number>;
} {
  const byPeriodId = new Map<string, HotelAdvanceAllocation>();
  const unallocatedByWorker = new Map<string, number>();

  const periodsByKey = new Map<string, HotelAdvancePeriodInput[]>();
  for (const period of periods) {
    const key = hotelAdvanceKey(period.worker_name, period.hotel_name);
    const list = periodsByKey.get(key) || [];
    list.push(period);
    periodsByKey.set(key, list);
  }

  const advancesByKey = new Map<string, HotelAdvanceInput[]>();
  for (const advance of advances) {
    if (advance.is_repaid) continue;
    const key = hotelAdvanceKey(advance.worker_name, advance.hotel_name);
    const list = advancesByKey.get(key) || [];
    list.push(advance);
    advancesByKey.set(key, list);
  }

  const keys = new Set([...periodsByKey.keys(), ...advancesByKey.keys()]);
  for (const key of keys) {
    const groupPeriods = [...(periodsByKey.get(key) || [])].sort(
      (a, b) =>
        (a.start_date || '').localeCompare(b.start_date || '') ||
        (a.effectiveEndDate || '').localeCompare(b.effectiveEndDate || '') ||
        a.id.localeCompare(b.id)
    );
    const groupAdvances = [...(advancesByKey.get(key) || [])].sort((a, b) =>
      (a.date || '').localeCompare(b.date || '')
    );

    let pool = 0;
    let advanceIndex = 0;
    for (const period of groupPeriods) {
      const end = period.effectiveEndDate || period.start_date || '';
      while (
        advanceIndex < groupAdvances.length &&
        (groupAdvances[advanceIndex].date || '') <= end
      ) {
        pool = round2(pool + Math.max(0, Number(groupAdvances[advanceIndex].amount) || 0));
        advanceIndex += 1;
      }

      const gross = Math.max(0, Number(period.grossTotal) || 0);
      const locked =
        period.status === 'paid' ? Math.max(0, Number(period.advances_amount) || 0) : pool;
      const allocated = round2(Math.min(locked, gross, pool));
      pool = round2(pool - allocated);
      byPeriodId.set(period.id, { allocated, gross, net: round2(gross - allocated) });
    }

    // Leftover pool plus advances dated after every period still carry.
    let unallocated = pool;
    while (advanceIndex < groupAdvances.length) {
      unallocated = round2(
        unallocated + Math.max(0, Number(groupAdvances[advanceIndex].amount) || 0)
      );
      advanceIndex += 1;
    }
    unallocatedByWorker.set(key, unallocated);
  }

  return { byPeriodId, unallocatedByWorker };
}
