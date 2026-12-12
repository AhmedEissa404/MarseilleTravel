import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TABLE_PREFS,
  hasTablePrefs,
  normalizeTablePrefsIdentity,
  parseTablePrefs,
  readTablePrefs,
  tablePrefsKey,
  writeTablePrefs,
  type TablePrefsStorage,
} from '../src/services/tablePrefs';
import { purgeDeviceOperationalData } from '../src/services/deviceData';

/** A localStorage stand-in with the shape both modules ask for. */
function fakeStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed));
  const storage: TablePrefsStorage & {
    length: number;
    key(index: number): string | null;
    removeItem(key: string): void;
    dump(): Record<string, string>;
  } = {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    key: (index) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
    dump: () => Object.fromEntries(map),
  };
  return storage;
}

test('defaults when nothing is stored, and per-field fallback on bad values', () => {
  assert.deepEqual(parseTablePrefs(null), DEFAULT_TABLE_PREFS);
  assert.deepEqual(parseTablePrefs(undefined), DEFAULT_TABLE_PREFS);
  assert.deepEqual(parseTablePrefs(''), DEFAULT_TABLE_PREFS);
  assert.deepEqual(parseTablePrefs('not json'), DEFAULT_TABLE_PREFS);
  assert.deepEqual(parseTablePrefs('"compact"'), DEFAULT_TABLE_PREFS);
  assert.deepEqual(parseTablePrefs('[100,"compact"]'), DEFAULT_TABLE_PREFS);
  assert.deepEqual(parseTablePrefs('{"pageSize":25,"density":"roomy"}'), DEFAULT_TABLE_PREFS);
  // A good field survives a bad sibling.
  assert.deepEqual(parseTablePrefs('{"pageSize":100,"density":"roomy"}'), {
    pageSize: 100,
    density: 'comfortable',
  });
  assert.deepEqual(parseTablePrefs('{"pageSize":"100","density":"compact"}'), {
    pageSize: 50,
    density: 'compact',
  });
  assert.deepEqual(parseTablePrefs('{"pageSize":100,"density":"compact","extra":true}'), {
    pageSize: 100,
    density: 'compact',
  });
});

test('identity is normalized, with a local fallback', () => {
  assert.equal(normalizeTablePrefsIdentity('  Ahmed@Example.COM '), 'ahmed@example.com');
  assert.equal(normalizeTablePrefsIdentity(''), 'local');
  assert.equal(normalizeTablePrefsIdentity(null), 'local');
  assert.equal(normalizeTablePrefsIdentity(undefined), 'local');
  assert.equal(tablePrefsKey('Ahmed@Example.com'), 'marsilia_table_prefs:ahmed@example.com');
  assert.equal(tablePrefsKey(null), 'marsilia_table_prefs:local');
});

test('prefs are isolated per signed-in identity', () => {
  const storage = fakeStorage({ marsilia_last_identity: 'first@example.com' });
  assert.equal(hasTablePrefs(storage), false);
  assert.deepEqual(readTablePrefs(storage), DEFAULT_TABLE_PREFS);

  writeTablePrefs({ pageSize: 100 }, storage);
  writeTablePrefs({ density: 'compact' }, storage);
  assert.equal(hasTablePrefs(storage), true);
  assert.deepEqual(readTablePrefs(storage), { pageSize: 100, density: 'compact' });
  assert.deepEqual(JSON.parse(storage.dump()['marsilia_table_prefs:first@example.com']), {
    pageSize: 100,
    density: 'compact',
  });

  // A different person on the same device starts from the defaults and
  // does not disturb the first person's saved choice.
  storage.setItem('marsilia_last_identity', 'Second@Example.com');
  assert.equal(hasTablePrefs(storage), false);
  assert.deepEqual(readTablePrefs(storage), DEFAULT_TABLE_PREFS);
  writeTablePrefs({ density: 'compact' }, storage);
  assert.deepEqual(readTablePrefs(storage), { pageSize: 50, density: 'compact' });

  storage.setItem('marsilia_last_identity', 'first@example.com');
  assert.deepEqual(readTablePrefs(storage), { pageSize: 100, density: 'compact' });

  // No identity at all (local mode) keeps its own bucket.
  const local = fakeStorage();
  writeTablePrefs({ pageSize: 100 }, local);
  assert.deepEqual(Object.keys(local.dump()), ['marsilia_table_prefs:local']);
  assert.deepEqual(readTablePrefs(local), { pageSize: 100, density: 'comfortable' });
});

test('only validated values are ever written', () => {
  const storage = fakeStorage({ marsilia_last_identity: 'a@example.com' });
  const written = writeTablePrefs(
    { pageSize: 25 as never, density: 'roomy' as never },
    storage
  );
  assert.deepEqual(written, DEFAULT_TABLE_PREFS);
  assert.deepEqual(JSON.parse(storage.dump()['marsilia_table_prefs:a@example.com']), {
    pageSize: 50,
    density: 'comfortable',
  });
});

test('sign-out purge removes the table prefs with the rest of marsilia_*', () => {
  const storage = fakeStorage({
    marsilia_last_identity: 'a@example.com',
    'marsilia_table_prefs:a@example.com': '{"pageSize":100,"density":"compact"}',
    'marsilia_table_prefs:local': '{"pageSize":100,"density":"comfortable"}',
    marsilia_custom_supabase_url: 'https://example.supabase.co',
    marsilia_custom_supabase_anon_key: 'public-anon-key',
    unrelated_key: 'keep me',
  });

  const removed = purgeDeviceOperationalData(storage, fakeStorage());

  assert.ok(removed.includes('marsilia_table_prefs:a@example.com'));
  assert.ok(removed.includes('marsilia_table_prefs:local'));
  assert.deepEqual(storage.dump(), {
    marsilia_last_identity: 'a@example.com',
    marsilia_custom_supabase_url: 'https://example.supabase.co',
    marsilia_custom_supabase_anon_key: 'public-anon-key',
    unrelated_key: 'keep me',
  });
  assert.deepEqual(readTablePrefs(storage), DEFAULT_TABLE_PREFS);
});
