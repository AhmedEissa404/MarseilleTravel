import { getFullLocalBackup } from './database';
import { toLocalDateString } from '../utils/dates';

/**
 * A safety copy of everything, taken once a day on this device.
 *
 * It runs the first time the app is opened each day, keeps the last
 * AUTO_BACKUP_KEEP copies, and touches nothing else: no Supabase call, no new
 * permission, no upload, and no file that downloads itself. The copies live in
 * IndexedDB rather than localStorage, because a full backup of a year of
 * operations is bigger than the space localStorage shares with the app's own
 * data.
 *
 * 30 days, decided by the owner on 2026-12-08: a month of copies on the device,
 * each one downloadable as a file from the settings card.
 */
export const AUTO_BACKUP_KEEP = 30;

const DB_NAME = 'marsilia_auto_backup';
const STORE_NAME = 'snapshots';
const LAST_RUN_KEY = 'marsilia_last_auto_backup_date';
const INFO_KEY = 'marsilia_auto_backup_info';

export interface AutoBackupMeta {
  /** Local day the copy was taken, as YYYY-MM-DD. */
  date: string;
  /** Exact moment it was taken, ISO string. */
  createdAt: string;
  totalRecords: number;
  sizeKb: number;
}

interface AutoBackupRecord extends AutoBackupMeta {
  json: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexeddb-unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'date' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexeddb-open-failed'));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexeddb-request-failed'));
  });
}

async function putRecord(record: AutoBackupRecord): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('indexeddb-write-failed'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('indexeddb-write-aborted'));
    };
  });
}

/** Keeps the newest `keep` copies and drops the rest. Returns how many remain. */
async function trimToKeep(keep: number): Promise<number> {
  const db = await openDb();
  return new Promise<number>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const keysRequest = store.getAllKeys();
    let remaining = 0;
    keysRequest.onsuccess = () => {
      const sorted = (keysRequest.result as string[]).slice().sort();
      const extra = sorted.slice(0, Math.max(0, sorted.length - keep));
      extra.forEach((key) => store.delete(key));
      remaining = sorted.length - extra.length;
    };
    tx.oncomplete = () => {
      db.close();
      resolve(remaining);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('indexeddb-trim-failed'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('indexeddb-trim-aborted'));
    };
  });
}

export interface AutoBackupRunResult {
  ran: boolean;
  date?: string;
  kept?: number;
  reason?: 'already-today' | 'empty' | 'serialize-failed' | 'storage-failed';
}

/**
 * Takes today's copy if there is not one already. Safe to call on every open:
 * it returns straight away when today's copy exists.
 */
export async function runDailyAutoBackup(): Promise<AutoBackupRunResult> {
  const today = toLocalDateString(new Date());

  try {
    if (localStorage.getItem(LAST_RUN_KEY) === today) {
      return { ran: false, reason: 'already-today' };
    }
  } catch {
    // Private mode or a full quota: carry on and let the write below report it.
  }

  const backup = getFullLocalBackup();
  if (!backup.totalRecords) {
    return { ran: false, reason: 'empty' };
  }

  let json: string;
  try {
    json = JSON.stringify(backup);
  } catch {
    return { ran: false, reason: 'serialize-failed' };
  }

  const record: AutoBackupRecord = {
    date: today,
    createdAt: new Date().toISOString(),
    totalRecords: backup.totalRecords,
    sizeKb: Math.round((json.length / 1024) * 10) / 10,
    json,
  };

  try {
    await putRecord(record);
    const kept = await trimToKeep(AUTO_BACKUP_KEEP);
    try {
      localStorage.setItem(LAST_RUN_KEY, today);
      localStorage.setItem(
        INFO_KEY,
        JSON.stringify({
          date: record.date,
          createdAt: record.createdAt,
          totalRecords: record.totalRecords,
        })
      );
    } catch {
      // The copy itself is safe; only the "already done today" marker is lost.
    }
    if (typeof window !== 'undefined') {
      // The settings card is already on screen when this lands, so it hears about it.
      window.dispatchEvent(new CustomEvent('marsilia_auto_backup_done', { detail: { date: today } }));
    }
    return { ran: true, date: today, kept };
  } catch (err) {
    console.warn('daily auto backup failed:', err);
    return { ran: false, reason: 'storage-failed' };
  }
}

/** The copies on this device, newest first. */
export async function listAutoBackups(): Promise<AutoBackupMeta[]> {
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const records = await requestToPromise(tx.objectStore(STORE_NAME).getAll());
      return (records as AutoBackupRecord[])
        .map(({ date, createdAt, totalRecords, sizeKb }) => ({ date, createdAt, totalRecords, sizeKb }))
        .sort((a, b) => (a.date < b.date ? 1 : -1));
    } finally {
      db.close();
    }
  } catch (err) {
    console.warn('could not list auto backups:', err);
    return [];
  }
}

/** The stored file for one day, ready to hand to the restore path. */
export async function readAutoBackup(date: string): Promise<string | null> {
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const record = await requestToPromise(tx.objectStore(STORE_NAME).get(date));
      return (record as AutoBackupRecord | undefined)?.json ?? null;
    } finally {
      db.close();
    }
  } catch (err) {
    console.warn('could not read auto backup:', err);
    return null;
  }
}

export async function deleteAutoBackup(date: string): Promise<boolean> {
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      await requestToPromise(tx.objectStore(STORE_NAME).delete(date));
      return true;
    } finally {
      db.close();
    }
  } catch (err) {
    console.warn('could not delete auto backup:', err);
    return false;
  }
}

/**
 * Deletes every daily safety copy on this device. Sign-out calls this: the
 * copies hold a full backup, so leaving them behind would leave the whole
 * system readable on a shared device after the person has gone.
 */
export async function deleteAllAutoBackups(): Promise<void> {
  try {
    localStorage.removeItem(LAST_RUN_KEY);
    localStorage.removeItem(INFO_KEY);
  } catch {
    /* storage unavailable */
  }
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve) => {
    try {
      const request = indexedDB.deleteDatabase(DB_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
      request.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** What the last run recorded, for the settings card to show without opening the database. */
export function getAutoBackupInfo(): { date: string; createdAt: string; totalRecords: number } | null {
  try {
    const raw = localStorage.getItem(INFO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.date !== 'string') return null;
    return {
      date: parsed.date,
      createdAt: String(parsed.createdAt ?? ''),
      totalRecords: Number(parsed.totalRecords ?? 0),
    };
  } catch {
    return null;
  }
}
