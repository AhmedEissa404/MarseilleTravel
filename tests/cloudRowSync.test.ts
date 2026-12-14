import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingRowIds, reconcileCloudRows } from '../src/utils/operationSync';

type Row = { id: string; amount?: number };
const row = (id: string): Row => ({ id, amount: 100 });

const GENERIC_TABLES = [
  'maintenance',
  'wallet_transactions',
  'driver_payments',
  'weekly_settlements',
  'hotel_work',
  'hotel_fuel',
  'hotel_vehicle_expenses',
  'hotel_driver_advances',
];

test('clear-data: stale cache rows do not resurrect or re-upload when cloud is empty', () => {
  for (const table of [...GENERIC_TABLES, 'drivers', 'vehicles', 'universities']) {
    const pending = pendingRowIds(table, []);
    const { merged, toUpload, droppedStale } = reconcileCloudRows([], [row('old-1'), row('old-2')], pending);
    assert.deepEqual(merged, [], table);
    assert.deepEqual(toUpload, [], table);
    assert.equal(droppedStale.length, 2, table);
  }
});

test('row deleted on another device disappears from this device cache', () => {
  const { merged, droppedStale } = reconcileCloudRows([row('kept')], [row('kept'), row('deleted-elsewhere')], new Set());
  assert.deepEqual(merged.map((r) => r.id), ['kept']);
  assert.deepEqual(droppedStale.map((r) => r.id), ['deleted-elsewhere']);
});

test('genuinely pending offline insert is kept and uploaded', () => {
  const pending = pendingRowIds('maintenance', [
    { table: 'maintenance', op: 'insert', payload: { id: 'new-1' } },
  ]);
  assert.deepEqual([...pending], ['new-1']);
  const { merged, toUpload } = reconcileCloudRows(
    [row('cloud-1')],
    [row('cloud-1'), row('new-1'), row('stale-1')],
    pending
  );
  assert.deepEqual(merged.map((r) => r.id), ['cloud-1', 'new-1']);
  assert.deepEqual(toUpload.map((r) => r.id), ['new-1']);
});

test('pending update proves a cache-only row is still owed to the cloud', () => {
  const pending = pendingRowIds('wallet_transactions', [
    { table: 'wallet_transactions', op: 'update', targetId: 'edited-1', payload: { amount: 5 } },
  ]);
  assert.deepEqual([...pending], ['edited-1']);
  const { merged, toUpload } = reconcileCloudRows([], [row('edited-1')], pending);
  assert.deepEqual(merged.map((r) => r.id), ['edited-1']);
  assert.deepEqual(toUpload.map((r) => r.id), ['edited-1']);
});

test('pending detection is per table: another table queue entry proves nothing', () => {
  const entries = [
    { table: 'drivers', op: 'insert', payload: { id: 'same-id' } },
    { table: 'hotel_work', op: 'update', targetId: 'same-id', payload: { amount: 1 } },
  ];
  assert.deepEqual([...pendingRowIds('drivers', entries)], ['same-id']);
  assert.deepEqual([...pendingRowIds('vehicles', entries)], []);
  const { merged, droppedStale } = reconcileCloudRows([], [row('same-id')], pendingRowIds('vehicles', entries));
  assert.deepEqual(merged, []);
  assert.equal(droppedStale.length, 1);
});

test('queued delete wins over an earlier queued insert for the same row', () => {
  const pending = pendingRowIds('driver_payments', [
    { table: 'driver_payments', op: 'insert', payload: { id: 'gone-1' } },
    { table: 'driver_payments', op: 'delete', targetId: 'gone-1' },
    { table: 'driver_payments', op: 'insert', payload: { id: 'kept-1' } },
  ]);
  assert.deepEqual([...pending], ['kept-1']);
  const { merged } = reconcileCloudRows([], [row('gone-1'), row('kept-1')], pending);
  assert.deepEqual(merged.map((r) => r.id), ['kept-1']);
});

test('malformed queue entries and rows are ignored, cloud rows pass through', () => {
  const pending = pendingRowIds('hotel_fuel', [
    { table: 'hotel_fuel', op: 'insert' },
    { table: 'hotel_fuel', op: 'update', payload: {} },
    null as any,
    undefined as any,
  ]);
  assert.deepEqual([...pending], []);
  const { merged, toUpload, droppedStale } = reconcileCloudRows(
    [row('cloud-1'), null as any],
    [null as any, { amount: 1 } as any, row('cloud-1')],
    pending
  );
  assert.deepEqual(merged.map((r) => r.id), ['cloud-1']);
  assert.deepEqual(toUpload, []);
  assert.deepEqual(droppedStale, []);
});
