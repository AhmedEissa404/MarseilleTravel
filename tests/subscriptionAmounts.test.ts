import test from 'node:test';
import assert from 'node:assert/strict';
import {
  effectiveSubscriptionAmounts,
  effectiveSubscriptionPrice,
  subscriptionRemaining,
  subscriptionStatus,
  SUBSCRIPTION_STATUS_LABEL,
} from '../src/utils/subscriptionAmounts.ts';
import { buildUniversityDashboard, DEFAULT_TERM_ID } from '../src/services/universitySubscriptions.ts';
import type { StudentSubscription } from '../src/types.ts';

test('no remaining balance: price becomes exactly what was paid', () => {
  // Overpaid: price rises to the paid amount, remaining 0, settled — never دفع زيادة.
  assert.deepEqual(effectiveSubscriptionAmounts(4000, 4500), {
    price: 4500, paid: 4500, remaining: 0, status: 'paid',
  });
  assert.equal(effectiveSubscriptionPrice(4000, 4500), 4500);
  assert.equal(subscriptionRemaining(4000, 4500), 0);
  assert.equal(subscriptionStatus(4000, 4500), 'paid');
  assert.equal(SUBSCRIPTION_STATUS_LABEL[subscriptionStatus(4000, 4500)], 'سدد بالكامل');

  // Exactly paid: unchanged.
  assert.deepEqual(effectiveSubscriptionAmounts(4000, 4000), {
    price: 4000, paid: 4000, remaining: 0, status: 'paid',
  });

  // Paid with no stored price yet: price is what he paid.
  assert.deepEqual(effectiveSubscriptionAmounts(0, 2500), {
    price: 2500, paid: 2500, remaining: 0, status: 'paid',
  });
});

test('still owing: price and remaining are unchanged', () => {
  assert.deepEqual(effectiveSubscriptionAmounts(4000, 2500), {
    price: 4000, paid: 2500, remaining: 1500, status: 'partial',
  });
  assert.deepEqual(effectiveSubscriptionAmounts(4000, 0), {
    price: 4000, paid: 0, remaining: 4000, status: 'unpaid',
  });
});

test('zero stays zero', () => {
  assert.deepEqual(effectiveSubscriptionAmounts(0, 0), {
    price: 0, paid: 0, remaining: 0, status: 'paid',
  });
  assert.equal(effectiveSubscriptionPrice(undefined, undefined), 0);
});

function sub(partial: Partial<StudentSubscription>): StudentSubscription {
  return {
    id: Math.random().toString(36).slice(2),
    term_id: DEFAULT_TERM_ID,
    student_name: 'طالب تجريبي',
    phone: '01000000000',
    university: 'الدلتا',
    subscription_type: 'جامعي',
    amount: 8000,
    paid_amount: 8000,
    date: '2026-09-01',
    source_channel: 'بريد الدلتا',
    ...partial,
  };
}

test('dashboard totals use effective price and overpayment offsets nobody', () => {
  const dashboard = buildUniversityDashboard({
    subscriptions: [
      // Overpaid by 500: counts at price 8500, settled.
      sub({ student_name: 'طالب أول', amount: 8000, paid_amount: 8500 }),
      // Owes 2000: the 500 above must not reduce his balance.
      sub({ student_name: 'طالب ثانٍ', amount: 5000, paid_amount: 3000, source_channel: 'هشام' }),
      // New subscription, nothing set yet.
      sub({ student_name: 'طالب ثالث', amount: 0, paid_amount: 0, source_channel: 'هشام' }),
    ],
    withdrawals: [],
    expenses: [],
  });

  assert.equal(dashboard.totals.price, 13500);
  assert.equal(dashboard.totals.paid, 11500);
  assert.equal(dashboard.totals.remaining, 2000);
  assert.equal(dashboard.totals.price - dashboard.totals.remaining, dashboard.totals.paid);
  assert.equal(dashboard.totals.owingStudents, 1);
  assert.equal(dashboard.totals.settledStudents, 2);
  assert.equal(dashboard.byStatus.find((r) => r.name === 'سددوا بالكامل')?.students, 2);
  assert.equal(dashboard.byStatus.find((r) => r.name === 'عليهم باقي')?.remaining, 2000);
  assert.equal(
    dashboard.bySource.reduce((sum, row) => sum + row.price, 0),
    dashboard.totals.price,
    'breakdown prices reconcile with the dashboard total'
  );
});
