/**
 * Effective subscription amounts for display and totals.
 *
 * Ahmed's rule: a student with no remaining balance has a subscription price
 * exactly equal to what he paid. This is a presentation/calculation
 * normalization only — stored amount/paid_amount values are never rewritten.
 * `paid` here is the student's total paid; in the ledger paid_amount already
 * includes later_paid_amount (the latter is only the "paid after
 * registration" portion), so callers must not add the two together.
 */
export type SubscriptionStatus = 'paid' | 'partial' | 'unpaid' | 'over';

export interface EffectiveSubscriptionAmounts {
  /** Price to show/use: total paid when settled, otherwise the stored price. */
  price: number;
  /** Total paid, rounded to piasters. */
  paid: number;
  /** Still owed; never negative. */
  remaining: number;
  status: SubscriptionStatus;
}

const round2 = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

export function effectiveSubscriptionAmounts(
  price: unknown,
  totalPaid: unknown
): EffectiveSubscriptionAmounts {
  const storedPrice = Math.max(0, round2(price));
  const paid = Math.max(0, round2(totalPaid));
  const settled = paid >= storedPrice && (storedPrice > 0 || paid > 0);
  const effectivePrice = settled ? paid : storedPrice;
  const remaining = Math.max(0, round2(effectivePrice - paid));
  const status: SubscriptionStatus =
    remaining === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
  return { price: effectivePrice, paid, remaining, status };
}

export function effectiveSubscriptionPrice(price: unknown, totalPaid: unknown): number {
  return effectiveSubscriptionAmounts(price, totalPaid).price;
}

/** الباقي بعد تطبيع السعر: صفر لمن سدّد أو دفع أكثر، ولا يظهر سالب أبدًا. */
export function subscriptionRemaining(price: unknown, totalPaid: unknown): number {
  return effectiveSubscriptionAmounts(price, totalPaid).remaining;
}

export function subscriptionStatus(price: unknown, totalPaid: unknown): SubscriptionStatus {
  return effectiveSubscriptionAmounts(price, totalPaid).status;
}

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  paid: 'سدد بالكامل',
  partial: 'عليه باقي',
  unpaid: 'ما دفعش',
  // Kept for type compatibility with older stored values; the effective
  // calculation above never returns it — overpayment is settled, price = paid.
  over: 'دفع زيادة',
};
