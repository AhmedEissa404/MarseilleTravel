import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileOperations, pendingOperationIds } from '../src/utils/operationSync';

type Op = { id: string; date: string; vehicle_id?: string };
const op = (id: string): Op => ({ id, date: '2026-12-01', vehicle_id: 'v1' });
const equal = (a: Op, b: Op) => a.id === b.id;

test('clear-data: stale cache operations do not resurrect or re-upload when cloud is empty', () => {
  const stale = [op('old-1'), op('old-2')];
  const { merged, toUpload, droppedStale } = reconcileOperations([], stale, new Set(), new Set(), equal);
  assert.deepEqual(merged, []);
  assert.deepEqual(toUpload, []);
  assert.equal(droppedStale.length, 2);
});

test('deleted operation stays deleted even if cloud still returns it', () => {
  const { merged } = reconcileOperations([op('a'), op('b')], [op('a'), op('b')], new Set(['a']), new Set(), equal);
  assert.deepEqual(merged.map((o) => o.id), ['b']);
});

test('genuinely pending offline operation is kept and uploaded', () => {
  const pending = pendingOperationIds([
    { table: 'operations', op: 'insert', payload: { id: 'new-1' } },
    { table: 'operations', op: 'delete', targetId: 'gone-1' },
    { table: 'drivers', op: 'insert', payload: { id: 'drv-1' } },
  ]);
  assert.deepEqual([...pending], ['new-1']);
  const { merged, toUpload } = reconcileOperations([op('cloud-1')], [op('cloud-1'), op('new-1'), op('stale-1')], new Set(), pending, equal);
  assert.deepEqual(merged.map((o) => o.id), ['cloud-1', 'new-1']);
  assert.deepEqual(toUpload.map((o) => o.id), ['new-1']);
});

test('operation deleted on another device disappears from this device cache', () => {
  const { merged, droppedStale } = reconcileOperations([op('kept')], [op('kept'), op('deleted-elsewhere')], new Set(), new Set(), equal);
  assert.deepEqual(merged.map((o) => o.id), ['kept']);
  assert.deepEqual(droppedStale.map((o) => o.id), ['deleted-elsewhere']);
});
