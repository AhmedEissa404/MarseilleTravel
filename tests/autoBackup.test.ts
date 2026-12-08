import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_BACKUP_KEEP, runDailyAutoBackup, getAutoBackupInfo } from '../src/services/autoBackup';
import { toLocalDateString } from '../src/utils/dates';

/** A tiny stand-in for the browser's localStorage, so the once-a-day gate can be tested. */
function installFakeLocalStorage(initial: Record<string, string> = {}): void {
  const store = new Map<string, string>(Object.entries(initial));
  const fake = {
    get length() {
      return store.size;
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    getItem: (key: string) => (store.has(key) ? (store.get(key) as string) : null),
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
  (globalThis as any).localStorage = fake;
}

test('an empty app takes no copy, and a missing IndexedDB never throws', async () => {
  installFakeLocalStorage();
  const result = await runDailyAutoBackup();
  assert.equal(result.ran, false, 'nothing was stored');
  assert.equal(result.reason, 'empty', 'an empty app is not worth a copy');
});

test('opening the app twice in one day takes one copy, not two', async () => {
  installFakeLocalStorage({ marsilia_last_auto_backup_date: toLocalDateString(new Date()) });
  const result = await runDailyAutoBackup();
  assert.equal(result.ran, false);
  assert.equal(result.reason, 'already-today');
});

test('the last copy is read back for the settings card, and rubbish reads as nothing', () => {
  installFakeLocalStorage({
    marsilia_auto_backup_info: JSON.stringify({
      date: '2026-12-08',
      createdAt: '2026-12-08T06:00:00.000Z',
      totalRecords: 412,
    }),
  });
  const info = getAutoBackupInfo();
  assert.equal(info?.date, '2026-12-08');
  assert.equal(info?.totalRecords, 412);

  installFakeLocalStorage({ marsilia_auto_backup_info: 'not json' });
  assert.equal(getAutoBackupInfo(), null);
});

test('the device keeps a month of daily copies', () => {
  // The owner asked for 30 copies instead of 7, each one downloadable as a file.
  assert.equal(AUTO_BACKUP_KEEP, 30);
});
