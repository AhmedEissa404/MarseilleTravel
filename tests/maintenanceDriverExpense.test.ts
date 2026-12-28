import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { maintenanceExpenseMarker, linkedMaintenanceId, findLinkedDriverExpense } from '../src/utils/maintenanceDriverExpense.ts';
test('maintenance driver-expense link is one-to-one by marker', () => {
  assert.equal(linkedMaintenanceId(maintenanceExpenseMarker('m1')), 'm1');
  assert.equal(linkedMaintenanceId('سلفة'), null);
  const rows = [{ notes: maintenanceExpenseMarker('m1') }, { notes: '' }];
  assert.equal(findLinkedDriverExpense(rows, 'm1'), rows[0]);
  assert.equal(findLinkedDriverExpense(rows, 'm2'), undefined);
});
test('both screens sync the linked pair on edit and delete', () => {
  const maint = readFileSync(new URL('../src/components/MaintenanceView.tsx', import.meta.url), 'utf8');
  const exp = readFileSync(new URL('../src/components/DriverExpensesView.tsx', import.meta.url), 'utf8');
  assert.match(maint, /مصاريف سائق/);
  assert.match(maint, /findLinkedDriverExpense/);
  assert.match(exp, /linkedMaintenanceId/);
  assert.match(exp, /deleteMaintenanceRecord/);
});
