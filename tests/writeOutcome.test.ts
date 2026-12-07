import test from 'node:test';
import assert from 'node:assert/strict';
import { enqueueWrite, getQueuedWriteCount, getWriteQueueSnapshot } from '../src/services/supabase';
import {
  beginWrite,
  writeOutcome,
  savedNotice,
  deletedNotice,
  QUEUED_SAVE_NOTICE,
  QUEUED_DELETE_NOTICE,
} from '../src/services/database';

// A tiny localStorage so the retry queue can run outside a browser.
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => {
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => store.clear(),
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size;
  },
} as Storage;

test('a save that reaches the cloud is reported as saved', () => {
  const mark = beginWrite();
  const outcome = writeOutcome(mark);

  assert.equal(outcome, 'cloud');
  assert.equal(savedNotice('تم حفظ التشغيلة', outcome), 'تم حفظ التشغيلة');
});

test('a save that only reached the device is not reported as saved', () => {
  const mark = beginWrite();

  enqueueWrite({
    table: 'operations',
    op: 'update',
    targetId: 'op-1',
    payload: { id: 'op-1' },
    error: new Error('offline'),
  });

  const outcome = writeOutcome(mark);
  assert.equal(outcome, 'queued');
  assert.equal(savedNotice('تم حفظ التشغيلة', outcome), QUEUED_SAVE_NOTICE);
  assert.equal(deletedNotice('تم حذف التشغيلة', outcome), QUEUED_DELETE_NOTICE);
});

test('a delete that only happened on the device says so, in its own words', () => {
  const mark = beginWrite();
  enqueueWrite({ table: 'wallet_transactions', op: 'delete', targetId: 'w-1', error: new Error('offline') });

  assert.equal(deletedNotice('تم الحذف', writeOutcome(mark)), QUEUED_DELETE_NOTICE);
  assert.notEqual(QUEUED_DELETE_NOTICE, QUEUED_SAVE_NOTICE);
});

test('the queue collapses repeats of one row, but every parking is counted', () => {
  const before = getQueuedWriteCount();
  const mark = beginWrite();

  enqueueWrite({ table: 'driver_expenses', op: 'update', targetId: 'e-1', payload: { id: 'e-1' }, error: new Error('offline') });
  enqueueWrite({ table: 'driver_expenses', op: 'update', targetId: 'e-1', payload: { id: 'e-1' }, error: new Error('offline') });

  assert.equal(getQueuedWriteCount() - before, 2, 'both attempts are counted');
  assert.equal(writeOutcome(mark), 'queued');
  const queuedForRow = getWriteQueueSnapshot().entries.filter((e) => e.targetId === 'e-1');
  assert.equal(queuedForRow.length, 1, 'the row is replayed once, not twice');
});

test('a write that lands after a queued one is still reported honestly', () => {
  const mark = beginWrite();
  assert.equal(writeOutcome(mark), 'cloud', 'nothing new was parked, so this one landed');
});
