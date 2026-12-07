import test from 'node:test';
import assert from 'node:assert/strict';
import { runPagedQuery } from '../src/services/supabase';

/**
 * A stand-in for a PostgREST query builder. PostgREST answers at most 1000 rows
 * per request whatever range is asked for, so the fake caps each page the same
 * way and records the ranges it was asked for.
 */
function fakeTable(totalRows: number) {
  const calls: Array<[number, number]> = [];
  const builder = {
    range(from: number, to: number) {
      calls.push([from, to]);
      const upper = Math.min(to, from + 999, totalRows - 1);
      const rows: Array<{ id: number }> = [];
      for (let i = from; i <= upper; i++) rows.push({ id: i + 1 });
      return Promise.resolve({ data: rows, error: null });
    },
  };
  return { builder, calls };
}

test('reads every row of a table larger than the 1000-row ceiling', async () => {
  const { builder, calls } = fakeTable(1234);
  const { data, error } = await runPagedQuery<{ id: number }>(builder);

  assert.equal(error, null);
  assert.equal(data?.length, 1234, 'all 1234 rows come back, not the first 1000');
  assert.equal(data?.[0].id, 1);
  assert.equal(data?.[1233].id, 1234, 'the last row is the last row of the table');
  assert.deepEqual(calls, [
    [0, 999],
    [1000, 1999],
  ]);
});

test('a table of exactly 1000 rows is read in one page', async () => {
  const { builder, calls } = fakeTable(1000);
  const { data } = await runPagedQuery<{ id: number }>(builder);

  assert.equal(data?.length, 1000);
  assert.equal(calls.length, 2, 'one full page, then one empty page to prove there is no more');
});

test('an empty table reads nothing and asks once', async () => {
  const { builder, calls } = fakeTable(0);
  const { data, error } = await runPagedQuery<{ id: number }>(builder);

  assert.equal(error, null);
  assert.equal(data?.length, 0);
  assert.equal(calls.length, 1);
});

test('a failure on a later page is returned, not hidden behind the rows read so far', async () => {
  let call = 0;
  const failing = {
    range() {
      call++;
      if (call === 1) {
        const rows = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1 }));
        return Promise.resolve({ data: rows, error: null });
      }
      return Promise.resolve({ data: null, error: { message: 'network down' } });
    },
  };

  const { data, error } = await runPagedQuery(failing);

  assert.equal(data, null, 'a partial read is never returned as if it were the whole table');
  assert.equal((error as { message: string }).message, 'network down');
});
