import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildUniversityDashboard } from '../src/services/universitySubscriptions.ts';

const debts = [
  { amount: 1000, is_settled: false },
  { amount: 500, is_settled: false },
];

test('marking an external debt settled deducts it from the outstanding total', () => {
  const before = buildUniversityDashboard({ subscriptions: [], withdrawals: [], expenses: [], externalDebts: debts });
  assert.equal(before.totals.externalDebts, 1500);
  const settled = debts.map((d, i) => (i === 0 ? { ...d, is_settled: true } : d));
  const after = buildUniversityDashboard({ subscriptions: [], withdrawals: [], expenses: [], externalDebts: settled });
  assert.equal(after.totals.externalDebts, 500);
  const restored = buildUniversityDashboard({ subscriptions: [], withdrawals: [], expenses: [], externalDebts: debts });
  assert.equal(restored.totals.externalDebts, 1500);
});

test('each debt row has a direct settled checkbox', () => {
  const panels = readFileSync(new URL('../src/components/UniversityPanels.tsx', import.meta.url), 'utf8');
  assert.match(panels, /onToggleDebtSettled\(row, e\.target\.checked\)/);
});
