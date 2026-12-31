import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ownerWorkedCars,
  convertDynamicToExternalWeeklyData,
  consolidateWeeks,
} from '../src/services/dynamicExternalWeeklyService';

// Ahmed, 2026-12-31: a contractor with no car worked in the open week does
// not appear in the dashboard, and the same in print.
const worked = {
  id: 'w', ownerName: 'اشتغل', ratePerDay: 1000,
  cars: [{ id: 'c1', name: 'عربية 1', activeDays: ['sat', 'sun'] }],
};
const idle = {
  id: 'i', ownerName: 'ماشتغلش', ratePerDay: 1000,
  cars: [
    { id: 'c2', name: 'عربية 2', activeDays: [] },
    { id: 'c3', name: 'عربية 3', activeDays: ['fri'] },
  ],
};

test('ownerWorkedCars counts only runs inside the week days', () => {
  assert.equal(ownerWorkedCars(worked as any), 2);
  assert.equal(ownerWorkedCars(idle as any), 0);
});

test('print data excludes the idle contractor and its registered cars', () => {
  const data = convertDynamicToExternalWeeklyData({
    owners: [worked, idle], expenses: [],
  } as any);
  assert.deepEqual(data.externalOwners.map((o) => o.ownerName), ['اشتغل']);
  assert.equal(data.stats.totalExternalCars, 2);
  assert.equal(data.stats.externalOwnersCount, 1);
  assert.deepEqual(data.carsCountRows.map((r) => r.ownerName), ['اشتغل']);
});

test('consolidated month excludes a contractor idle all month', () => {
  const summary = consolidateWeeks([{ owners: [worked, idle], expenses: [] } as any]);
  assert.deepEqual(summary.contractors.map((c) => c.ownerName), ['اشتغل']);
  assert.equal(summary.stats.totalExternalCars, 2);
  assert.equal(summary.contractors[0].weeklyBreakdown[0].carsCount, 2);
});

test('dashboard lists worked contractors only, input tab keeps everyone', () => {
  const source = readFileSync(
    new URL('../src/components/ExternalWeeklySettlementView.tsx', import.meta.url), 'utf8'
  );
  const dashboard = source.slice(
    source.indexOf("activeTab === 'dashboard' && ("),
    source.indexOf("activeTab === 'external_and_expenses' && (")
  );
  assert.match(dashboard, /dashboardContractors\.map/);
  assert.doesNotMatch(dashboard, /externalContractors/);
  const input = source.slice(source.indexOf("activeTab === 'external_and_expenses' && ("));
  assert.match(input, /externalContractors\.map/);
});
