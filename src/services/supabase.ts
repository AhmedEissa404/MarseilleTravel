import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { normalizeArabicText } from '../utils/arabic';
import { arabicUserError } from './notify';

export function cleanSupabaseUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  let url = rawUrl.trim();
  url = url.replace(/\/+$/, '');
  url = url.replace(/\/rest\/v1\/?$/i, '');
  url = url.replace(/\/+$/, '');
  return url;
}

export const STORAGE_CUSTOM_SUPABASE_URL = 'marsilia_custom_supabase_url';
export const STORAGE_CUSTOM_SUPABASE_KEY = 'marsilia_custom_supabase_anon_key';

/**
 * Checks if a Supabase URL or Anon Key is an obvious template placeholder
 * rather than a real user-provisioned project.
 */
export function isPlaceholderConfig(url: string, anonKey: string): boolean {
  if (!url || !anonKey) return true;
  const lowerUrl = url.toLowerCase().trim();
  const lowerKey = anonKey.toLowerCase().trim();

  if (
    lowerUrl.includes('your-project-ref') ||
    lowerUrl.includes('your-project') ||
    lowerUrl.includes('example.supabase.co') ||
    lowerUrl.includes('example.com') ||
    lowerUrl.includes('placeholder') ||
    lowerUrl === 'https://.supabase.co' ||
    lowerUrl === 'https://supabase.co'
  ) {
    return true;
  }

  if (
    lowerKey.includes('your-supabase-anon-key') ||
    lowerKey.includes('your-anon-key') ||
    lowerKey.includes('anon-key-here') ||
    lowerKey.includes('placeholder')
  ) {
    return true;
  }

  return false;
}

/**
 * A secret/service-role key must never live in the browser: it bypasses row
 * level security completely. The browser may only hold the anon/publishable
 * key. Detects the new `sb_secret_` keys and legacy JWTs whose role claim is
 * `service_role`. The key value itself is never logged or returned.
 */
export function isSecretSupabaseKey(key: string): boolean {
  const trimmed = (key || '').trim();
  if (!trimmed) return false;
  if (/^sb_secret_/i.test(trimmed)) return true;
  const parts = trimmed.split('.');
  if (parts.length === 3) {
    try {
      const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = payload + '='.repeat((4 - (payload.length % 4)) % 4);
      const decoded =
        typeof atob === 'function'
          ? atob(padded)
          : Buffer.from(padded, 'base64').toString('utf8');
      const claims = JSON.parse(decoded);
      return claims?.role === 'service_role';
    } catch {
      return false;
    }
  }
  return false;
}

export interface SupabaseConfigValidation {
  ok: boolean;
  message: string;
}

/**
 * Validates a Supabase connection before it is saved, tested, or used.
 * HTTPS is required; plain HTTP is accepted only for a local dev server.
 */
export function validateSupabaseConfig(url: string, anonKey: string): SupabaseConfigValidation {
  const cleanedUrl = cleanSupabaseUrl(url || '');
  const trimmedKey = (anonKey || '').trim();
  if (!cleanedUrl || !trimmedKey) {
    return { ok: false, message: 'يرجى إدخال عنوان المشروع ومفتاح الوصول كاملاً.' };
  }
  if (isPlaceholderConfig(cleanedUrl, trimmedKey)) {
    return { ok: false, message: 'العنوان أو المفتاح المُدخل عبارة عن نموذج تجريبي غير حقيقي.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(cleanedUrl);
  } catch {
    return { ok: false, message: 'رابط المشروع غير صحيح. انسخه كما هو من لوحة Supabase.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: 'رابط المشروع لا يجب أن يحتوي على اسم مستخدم أو كلمة مرور.' };
  }
  const isLocalhost = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(
    parsed.hostname.toLowerCase()
  );
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalhost)) {
    return {
      ok: false,
      message: 'يجب أن يبدأ رابط المشروع بـ https:// حتى لا تسافر البيانات مكشوفة.',
    };
  }
  if (isSecretSupabaseKey(trimmedKey)) {
    return {
      ok: false,
      message:
        'المفتاح ده مفتاح سري (service_role/secret) وممنوع يتحط في المتصفح لأنه بيعدي كل صلاحيات الأمان. استخدم مفتاح anon/publishable العام بس، وغيّر المفتاح السري من لوحة Supabase لو كان اتشارك قبل كده.',
    };
  }
  if (trimmedKey.length <= 15) {
    return { ok: false, message: 'مفتاح الوصول ناقص. انسخ مفتاح anon/publishable كاملاً.' };
  }
  return { ok: true, message: '' };
}

/**
 * Gets effective Supabase credentials prioritizing custom user settings in localStorage
 * followed by environment variables.
 */
export function getEffectiveSupabaseConfig(): {
  url: string;
  anonKey: string;
  isCustom: boolean;
  isPlaceholder: boolean;
} {
  const customUrl = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_CUSTOM_SUPABASE_URL) || '' : '';
  const customKey = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_CUSTOM_SUPABASE_KEY) || '' : '';

  if (customUrl && customKey) {
    const cleaned = cleanSupabaseUrl(customUrl);
    const placeholder = isPlaceholderConfig(cleaned, customKey);
    return {
      url: cleaned,
      anonKey: customKey.trim(),
      isCustom: true,
      isPlaceholder: placeholder,
    };
  }

  // `import.meta.env` is only defined under Vite. Outside a bundler (the test
  // runner, a plain node script) reading it directly throws, so read it safely.
  const env = ((import.meta as any).env || {}) as Record<string, string | undefined>;
  const rawEnvUrl = env.VITE_SUPABASE_URL || '';
  const cleanedEnvUrl = cleanSupabaseUrl(rawEnvUrl);
  const envKey = (env.VITE_SUPABASE_ANON_KEY || '').trim();
  const placeholder = isPlaceholderConfig(cleanedEnvUrl, envKey);

  return {
    url: cleanedEnvUrl,
    anonKey: envKey,
    isCustom: false,
    isPlaceholder: placeholder,
  };
}

export const isSupabaseConfigured = (): boolean => {
  const config = getEffectiveSupabaseConfig();
  if (config.isPlaceholder) return false;
  // A stored connection that is plain HTTP (outside localhost) or carries a
  // secret key is treated as no connection at all, never used as-is.
  return validateSupabaseConfig(config.url, config.anonKey).ok;
};

// Track connection offline state to prevent cascading failed fetch calls
let isSupabaseOffline = false;
let lastOfflineTimestamp = 0;
const OFFLINE_COOLDOWN_MS = 15000; // Auto-retry connection after 15 seconds

export function isSupabaseConnectionOffline(): boolean {
  if (isSupabaseOffline && Date.now() - lastOfflineTimestamp > OFFLINE_COOLDOWN_MS) {
    isSupabaseOffline = false;
  }
  return isSupabaseOffline;
}

export function markSupabaseOffline(): void {
  isSupabaseOffline = true;
  lastOfflineTimestamp = Date.now();
}

export function resetSupabaseOffline(): void {
  isSupabaseOffline = false;
  lastOfflineTimestamp = 0;
  missingTables.clear();
}

// -----------------------------------------------------------------------------
// DURABLE WRITE QUEUE
//
// Every write goes to Supabase first and falls back to localStorage when the
// network is down. Before this queue existed the fallback was silent: the caller
// got a normal-looking result, the UI said "تم", and the edit was lost or later
// overwritten by a refresh. Now a write that cannot reach Supabase is parked here,
// replayed automatically when the connection comes back, and reported to the UI.
// -----------------------------------------------------------------------------
export const WRITE_QUEUE_STORAGE_KEY = 'marsilia_write_queue';
const WRITE_QUEUE_MAX_ATTEMPTS = 25;
const WRITE_QUEUE_EVENT = 'marsilia_write_queue_changed';

export type QueuedWriteOp = 'insert' | 'update' | 'delete';

export interface QueuedWrite {
  id: string;
  table: string;
  op: QueuedWriteOp;
  payload?: Record<string, any>;
  targetId?: string;
  createdAt: string;
  attempts: number;
  lastError?: string;
  /**
   * Normalized email of the person who created this write. A queued write is
   * only ever replayed under that same identity. Entries written before this
   * binding existed have no owner and are dropped, never replayed under
   * whoever happens to sign in next.
   */
  owner?: string;
}

let writeQueueOwner: string | null = null;

/** Called by the access layer whenever the signed-in identity is known/changes. */
export function setWriteQueueOwner(email: string | null): void {
  writeQueueOwner = email ? email.trim().toLowerCase() : null;
}

export function getWriteQueueOwner(): string | null {
  return writeQueueOwner;
}

export interface WriteQueueSnapshot {
  pending: number;
  failed: number;
  lastError: string | null;
  entries: QueuedWrite[];
}

let flushingWriteQueue = false;

export function isFlushingWriteQueue(): boolean {
  return flushingWriteQueue;
}

function readWriteQueue(): QueuedWrite[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(WRITE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedWrite[]) : [];
  } catch {
    return [];
  }
}

function persistWriteQueue(list: QueuedWrite[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WRITE_QUEUE_STORAGE_KEY, JSON.stringify(list));
    }
  } catch (err) {
    console.warn('[WriteQueue] Could not persist queue:', err);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WRITE_QUEUE_EVENT, { detail: buildSnapshot(list) }));
  }
}

function buildSnapshot(list: QueuedWrite[]): WriteQueueSnapshot {
  const failed = list.filter((e) => e.attempts >= WRITE_QUEUE_MAX_ATTEMPTS);
  return {
    pending: list.length - failed.length,
    failed: failed.length,
    lastError: list.length > 0 ? list[list.length - 1].lastError || null : null,
    entries: list,
  };
}

export function getWriteQueueSnapshot(): WriteQueueSnapshot {
  return buildSnapshot(readWriteQueue());
}

export function getWriteQueueEventName(): string {
  return WRITE_QUEUE_EVENT;
}

const WRITE_QUEUE_SEQ_KEY = 'marsilia_write_queue_seq';

/**
 * How many writes this browser has had to park in the retry queue, ever.
 *
 * A write that moves this number did not reach the cloud: it is saved on the
 * device and will be replayed. Screens read it before a save and after it, so
 * they can say that instead of «تم».
 */
export function getQueuedWriteCount(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    return Number(localStorage.getItem(WRITE_QUEUE_SEQ_KEY) || 0) || 0;
  } catch {
    return 0;
  }
}

function bumpQueuedWriteCount(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(WRITE_QUEUE_SEQ_KEY, String(getQueuedWriteCount() + 1));
  } catch {
    // Storage refused: the queue itself could not be written either, so there is nothing to report.
  }
}

/**
 * Park a write that could not reach Supabase so it can be replayed later.
 * Repeated edits to the same row collapse into one entry, and a queued delete
 * replaces any queued insert/update for that row.
 */
export function enqueueWrite(entry: {
  table: string;
  op: QueuedWriteOp;
  payload?: Record<string, any>;
  targetId?: string;
  error?: any;
}): void {
  if (flushingWriteQueue) return;
  const queue = readWriteQueue();
  const lastError =
    entry.error?.message || entry.error?.details || (entry.error ? String(entry.error) : 'تعذر الوصول للسحابة');

  const owner = writeQueueOwner || undefined;
  const sameRow = (e: QueuedWrite) =>
    e.owner === owner &&
    e.table === entry.table &&
    (entry.op === 'insert'
      ? e.op === 'insert' && !!entry.payload?.id && e.payload?.id === entry.payload?.id
      : entry.targetId !== undefined && entry.targetId === e.targetId);

  let next = queue.filter((e) => !sameRow(e));

  if (entry.op !== 'delete' && entry.targetId !== undefined) {
    next = next.filter(
      (e) => !(e.owner === owner && e.table === entry.table && e.op === 'delete' && e.targetId === entry.targetId)
    );
  }

  next.push({
    id: `wq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    table: entry.table,
    op: entry.op,
    payload: entry.payload,
    targetId: entry.targetId,
    createdAt: new Date().toISOString(),
    attempts: 0,
    lastError,
    owner,
  });

  bumpQueuedWriteCount();
  persistWriteQueue(next);
  console.warn(`[WriteQueue] Queued ${entry.op} on ${entry.table} (${lastError}).`);
}

/** Replay queued writes. Returns how many landed and how many are still pending. */
export async function flushWriteQueue(): Promise<{ flushed: number; pending: number; failed: number }> {
  if (flushingWriteQueue) {
    const snapshot = getWriteQueueSnapshot();
    return { flushed: 0, pending: snapshot.pending, failed: snapshot.failed };
  }

  const queue = readWriteQueue();
  if (queue.length === 0) return { flushed: 0, pending: 0, failed: 0 };

  // No known identity, no replay: a queued write must never land under a
  // different person than the one who made it.
  if (!writeQueueOwner) {
    const snapshot = getWriteQueueSnapshot();
    return { flushed: 0, pending: snapshot.pending, failed: snapshot.failed };
  }

  // Another person's writes, and legacy entries with no owner, are dropped
  // rather than executed under the current identity; sign-out normally
  // purges the queue before this can happen.
  const ownQueue = queue.filter((entry) => {
    if (entry.owner === writeQueueOwner) return true;
    console.warn(
      `[WriteQueue] Dropped a queued ${entry.op} on ${entry.table}: it belongs to a different sign-in.`
    );
    return false;
  });
  if (ownQueue.length !== queue.length) persistWriteQueue(ownQueue);
  if (ownQueue.length === 0) return { flushed: 0, pending: 0, failed: 0 };

  const client = getSupabase();
  if (!client) return { flushed: 0, pending: getWriteQueueSnapshot().pending, failed: getWriteQueueSnapshot().failed };

  flushingWriteQueue = true;
  let flushed = 0;
  const remaining: QueuedWrite[] = [];

  try {
    for (const entry of ownQueue) {
      if (entry.attempts >= WRITE_QUEUE_MAX_ATTEMPTS) {
        remaining.push(entry);
        continue;
      }

      let error: any = null;
      try {
        if (entry.op === 'insert') {
          const res = await safeSupabaseInsert(entry.table, entry.payload || {});
          error = res.error;
        } else if (entry.op === 'update') {
          if (!entry.targetId) {
            error = new Error('معرّف السجل مفقود');
          } else {
            const res = await safeSupabaseUpdate(entry.table, entry.targetId, entry.payload || {});
            error = res.error;
          }
        } else {
          if (!entry.targetId) {
            error = new Error('معرّف السجل مفقود');
          } else {
            const res = await safeSupabaseDelete(entry.table, entry.targetId);
            error = res.error;
          }
        }
      } catch (err) {
        error = err;
      }

      if (!error) {
        flushed += 1;
        continue;
      }

      remaining.push({
        ...entry,
        attempts: entry.attempts + 1,
        lastError: arabicUserError(error, 'تعذر الحفظ في السحابة.'),
      });
    }
  } finally {
    flushingWriteQueue = false;
  }

  persistWriteQueue(remaining);
  if (flushed > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('marsilia_sync_success', { detail: { operation: 'flush', flushed } }));
    window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { key: 'write_queue' } }));
  }

  const snapshot = buildSnapshot(remaining);
  return { flushed, pending: snapshot.pending, failed: snapshot.failed };
}

/** Reset the retry counter on entries that gave up, then try them again. */
export async function retryFailedWrites(): Promise<{ flushed: number; pending: number; failed: number }> {
  const queue = readWriteQueue().map((e) =>
    e.owner === writeQueueOwner ? { ...e, attempts: 0 } : e
  );
  persistWriteQueue(queue);
  return flushWriteQueue();
}

export function clearWriteQueue(): void {
  persistWriteQueue([]);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void flushWriteQueue();
  });
  // A quiet periodic retry covers the case where the browser never fires
  // "online" (captive portal, flaky mobile data).
  window.setInterval(() => {
    if (readWriteQueue().length > 0 && !flushingWriteQueue) {
      void flushWriteQueue();
    }
  }, 30000);
}

export function isNetworkOrFetchError(error: any): boolean {
  if (!error) return false;
  const msg = typeof error.message === 'string' ? error.message : '';
  const details = typeof error.details === 'string' ? error.details : '';
  const name = error.name || '';
  return (
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('fetch failed') ||
    msg.includes('Load failed') ||
    details.includes('Failed to fetch') ||
    name === 'TypeError'
  );
}

// Client instance initialization
function initSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  const config = getEffectiveSupabaseConfig();
  try {
    return createClient(config.url, config.anonKey, {
      auth: {
        // The session has to survive a reload and a phone going to sleep,
        // otherwise the user signs in again every time he opens the app.
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  } catch (e) {
    console.warn('[Supabase] Failed initializing client:', e);
    return null;
  }
}

export let supabase: SupabaseClient | null = initSupabaseClient();

export function getSupabase(): SupabaseClient | null {
  if (!supabase && isSupabaseConfigured()) {
    supabase = initSupabaseClient();
  }
  return supabase;
}

export function saveCustomSupabaseConfig(url: string, anonKey: string): { success: boolean; message: string } {
  const cleanedUrl = cleanSupabaseUrl(url);
  const trimmedKey = anonKey.trim();

  const validation = validateSupabaseConfig(cleanedUrl, trimmedKey);
  if (!validation.ok) {
    return { success: false, message: validation.message };
  }

  try {
    localStorage.setItem(STORAGE_CUSTOM_SUPABASE_URL, cleanedUrl);
    localStorage.setItem(STORAGE_CUSTOM_SUPABASE_KEY, trimmedKey);
    resetSupabaseOffline();
    supabase = initSupabaseClient();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marsilia-supabase-config-changed'));
    }
    return { success: true, message: 'تم حفظ إعدادات الاتصال بنجاح!' };
  } catch (err: any) {
    return { success: false, message: `فشل الحفظ: ${err?.message || err}` };
  }
}

export function clearCustomSupabaseConfig(): void {
  try {
    localStorage.removeItem(STORAGE_CUSTOM_SUPABASE_URL);
    localStorage.removeItem(STORAGE_CUSTOM_SUPABASE_KEY);
    resetSupabaseOffline();
    supabase = initSupabaseClient();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marsilia-supabase-config-changed'));
    }
  } catch (e) {
    console.warn('Error clearing custom supabase config:', e);
  }
}

export interface SupabaseTestResult {
  success: boolean;
  message: string;
  tablesStatus?: { name: string; exists: boolean; error?: string }[];
  tablesCount?: number;
}

export async function testSupabaseConnection(
  testUrl?: string,
  testKey?: string
): Promise<SupabaseTestResult> {
  const targetUrl = testUrl ? cleanSupabaseUrl(testUrl) : getEffectiveSupabaseConfig().url;
  const targetKey = testKey ? testKey.trim() : getEffectiveSupabaseConfig().anonKey;

  const validation = validateSupabaseConfig(targetUrl, targetKey);
  if (!validation.ok) {
    return { success: false, message: validation.message };
  }

  try {
    const tempClient = createClient(targetUrl, targetKey, {
      auth: { persistSession: false },
    });

    const tablesToCheck = [
      'universities',
      'drivers',
      'vehicles',
      'operations',
      'driver_expenses',
      'maintenance',
      'wallet_transactions',
      'driver_payments',
      'hotel_work',
      'hotel_fuel',
      'external_weekly_settlements',
    ];

    const results = await Promise.allSettled(
      tablesToCheck.map(async (table) => {
        const { error } = await tempClient.from(table).select('id', { count: 'exact', head: true });
        if (error) {
          if (isTableMissingError(error)) {
            return { name: table, exists: false, error: 'الجدول غير موجود (PGRST205)' };
          }
          if (error.code === '42501') {
            return { name: table, exists: true, error: 'سياسة الأمان RLS تقيد الوصول' };
          }
          return { name: table, exists: false, error: arabicUserError(error, 'تعذر فحص الجدول') };
        }
        return { name: table, exists: true };
      })
    );

    const statuses = results.map((r, i) =>
      r.status === 'fulfilled' ? r.value : { name: tablesToCheck[i], exists: false, error: 'فشل الفحص' }
    );

    const missingTablesCount = statuses.filter((s) => !s.exists).length;
    const existingCount = statuses.filter((s) => s.exists).length;

    if (existingCount === 0) {
      return {
        success: false,
        message: 'تم الاتصال بالخادم ولكن لم يتم العثور على أي جدول. يرجى تشغيل كود إنشاء الجداول (SQL Script) في Supabase SQL Editor.',
        tablesStatus: statuses,
        tablesCount: 0,
      };
    }

    if (missingTablesCount > 0) {
      return {
        success: true,
        message: `تم الاتصال بنجاح! تم العثور على (${existingCount}) جدول من إجمالي (${tablesToCheck.length}). ينصح بتشغيل كود الـ SQL لإنشاء باقي الجداول.`,
        tablesStatus: statuses,
        tablesCount: existingCount,
      };
    }

    resetSupabaseOffline();
    return {
      success: true,
      message: 'الاتصال بقاعدة بيانات Supabase يعمل بشكل ممتاز! جميع الجداول الأساسية مهيأة وجاهزة للحفظ.',
      tablesStatus: statuses,
      tablesCount: existingCount,
    };
  } catch (err: any) {
    return {
      success: false,
      message: `تعذر الاتصال: ${err?.message || 'خطأ غير معروف'}`,
    };
  }
}

// Track tables that do not exist in the remote database (PGRST205)
// Automatically expires after 60 seconds to allow schema creation to take effect without reload
const missingTables = new Map<string, number>();
const MISSING_TABLE_TTL_MS = 60000;

export function isTableMissing(tableName: string): boolean {
  const ts = missingTables.get(tableName);
  if (!ts) return false;
  if (Date.now() - ts > MISSING_TABLE_TTL_MS) {
    missingTables.delete(tableName);
    return false;
  }
  return true;
}

export function markTableMissing(tableName: string): void {
  missingTables.set(tableName, Date.now());
}

export function isTableMissingError(error: any): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    (typeof error.message === 'string' && error.message.includes('Could not find the table'))
  );
}


/**
 * Runs a Supabase select to completion, 1000 rows at a time.
 *
 * PostgREST caps a response at 1000 rows (Supabase's default max-rows). Reads that
 * used a bare `.select('*')` therefore silently lost everything past the first
 * thousand rows and the app presented a partial set as the whole thing. Pass the
 * same builder you would have awaited; it is re-ranged per page.
 */
export async function runPagedQuery<T = any>(
  query: any,
  pageSize = 1000,
  maxPages = 100
): Promise<{ data: T[] | null; error: any }> {
  if (!query) return { data: null, error: new Error('Supabase query unavailable') };
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) return { data: null, error };
    if (!Array.isArray(data) || data.length === 0) break;
    rows.push(...(data as T[]));
    if (data.length < pageSize) break;
  }
  return { data: rows, error: null };
}

/**
 * Fetches every row of a table, page by page. `configure` is applied to each page's
 * builder (filters and ordering), so it must not mutate anything.
 */
export async function fetchAllRows<T = any>(
  table: string,
  configure?: (query: any) => any,
  pageSize = 1000
): Promise<{ data: T[] | null; error: any }> {
  const client = getSupabase();
  if (!client) return { data: null, error: new Error('Supabase client unavailable') };
  const rows: T[] = [];
  for (let page = 0; page < 100; page++) {
    let query: any = client.from(table).select('*');
    if (configure) query = configure(query);
    const from = page * pageSize;
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) return { data: null, error };
    if (!Array.isArray(data) || data.length === 0) break;
    rows.push(...(data as T[]));
    if (data.length < pageSize) break;
  }
  return { data: rows, error: null };
}

/**
 * Safe insert wrapper that automatically cleans undefined fields,
 * detects missing columns (PGRST204) or missing tables (PGRST205),
 * converts empty foreign key strings to null to prevent constraint violations,
 * handles RLS select variations, and ensures persistent write to Supabase.
 */
export async function safeSupabaseInsert<T = any>(
  tableName: string,
  record: Record<string, any>
): Promise<{ data: T | null; error: any }> {
  const client = getSupabase();
  if (!client) {
    return { data: null, error: new Error(`قاعدة بيانات Supabase غير مهيأة أو غير متصلة`) };
  }
  if (isTableMissing(tableName)) {
    return { data: null, error: new Error(`الجدول ${tableName} غير موجود في قاعدة بيانات Supabase`) };
  }

  // Clean undefined properties and convert empty optional foreign keys to null
  const currentPayload: Record<string, any> = {};
  for (const [k, v] of Object.entries(record)) {
    if (v !== undefined) {
      if ((k === 'university_id' || k === 'wallet_transaction_id') && v === '') {
        currentPayload[k] = null;
      } else {
        currentPayload[k] = v;
      }
    }
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const activeClient = getSupabase() || supabase;
      if (!activeClient) {
        return { data: null, error: new Error('Supabase client unavailable') };
      }

      const res = await activeClient.from(tableName).upsert([currentPayload], { onConflict: 'id' }).select();
      if (!res.error) {
        resetSupabaseOffline();
        const row = Array.isArray(res.data) && res.data.length > 0 ? res.data[0] : (currentPayload as T);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('marsilia_sync_success', { detail: { table: tableName, operation: 'insert' } }));
        }
        return { data: row as T, error: null };
      }

      // Check if error is due to missing column (PGRST204)
      if (res.error.code === 'PGRST204') {
        const match = res.error.message?.match(/Could not find the '([^']+)' column/);
        if (match && match[1]) {
          console.warn(`[Supabase] Column '${match[1]}' missing in table '${tableName}'. Retrying without it...`);
          delete currentPayload[match[1]];
          continue;
        }
      }

      // Foreign key constraint violation (23503) — entity referenced by foreign key does not exist in Supabase yet
      if (res.error.code === '23503') {
        let repaired = false;
        // Attempt to auto-sync missing driver, vehicle, or university without creating duplicates
        if (currentPayload.driver_id && typeof localStorage !== 'undefined') {
          try {
            const raw = localStorage.getItem('marsilia_drivers');
            if (raw) {
              const drivers = JSON.parse(raw);
              const found = Array.isArray(drivers) ? drivers.find((d: any) => d.id === currentPayload.driver_id) : null;
              if (found && found.name) {
                // Check if a driver with this name already exists in Supabase
                const normTargetName = normalizeArabicText(found.name);
                const { data: existingRemoteDrivers } = await activeClient.from('drivers').select('id, name');
                const matchedRemote = Array.isArray(existingRemoteDrivers)
                  ? existingRemoteDrivers.find((r: any) => normalizeArabicText(r.name) === normTargetName)
                  : null;

                if (matchedRemote) {
                  // Reuse existing remote ID instead of duplicating!
                  currentPayload.driver_id = matchedRemote.id;
                  repaired = true;
                } else {
                  await activeClient.from('drivers').upsert([{
                    id: found.id,
                    name: found.name || 'سائق',
                    phone: found.phone || '',
                    notes: found.notes || '',
                  }], { onConflict: 'id' });
                  repaired = true;
                }
              }
            }
          } catch (e) {
            console.warn('[Supabase] Failed auto-syncing driver for FK:', e);
          }
        }
        if (currentPayload.vehicle_id && typeof localStorage !== 'undefined') {
          try {
            const raw = localStorage.getItem('marsilia_vehicles');
            if (raw) {
              const vehicles = JSON.parse(raw);
              const found = Array.isArray(vehicles) ? vehicles.find((v: any) => v.id === currentPayload.vehicle_id) : null;
              if (found && (found.name || found.plate_number)) {
                const normName = normalizeArabicText(found.name);
                const normPlate = normalizeArabicText(found.plate_number);
                const { data: existingRemoteVehicles } = await activeClient.from('vehicles').select('id, name, plate_number');
                const matchedRemote = Array.isArray(existingRemoteVehicles)
                  ? existingRemoteVehicles.find((r: any) => {
                      if (normName && normalizeArabicText(r.name) === normName) return true;
                      if (normPlate && normalizeArabicText(r.plate_number) === normPlate) return true;
                      return false;
                    })
                  : null;

                if (matchedRemote) {
                  currentPayload.vehicle_id = matchedRemote.id;
                  repaired = true;
                } else {
                  await activeClient.from('vehicles').upsert([{
                    id: found.id,
                    name: found.name || 'سيارة',
                    plate_number: found.plate_number || '',
                    driver_id: null,
                    notes: found.notes || '',
                  }], { onConflict: 'id' });
                  repaired = true;
                }
              }
            }
          } catch (e) {
            console.warn('[Supabase] Failed auto-syncing vehicle for FK:', e);
          }
        }
        if (currentPayload.university_id && typeof localStorage !== 'undefined') {
          try {
            const raw = localStorage.getItem('marsilia_universities');
            if (raw) {
              const unis = JSON.parse(raw);
              const found = Array.isArray(unis) ? unis.find((u: any) => u.id === currentPayload.university_id) : null;
              if (found && found.name) {
                const normUniName = normalizeArabicText(found.name);
                const { data: existingRemoteUnis } = await activeClient.from('universities').select('id, name');
                const matchedRemote = Array.isArray(existingRemoteUnis)
                  ? existingRemoteUnis.find((r: any) => normalizeArabicText(r.name) === normUniName)
                  : null;

                if (matchedRemote) {
                  currentPayload.university_id = matchedRemote.id;
                  repaired = true;
                } else {
                  await activeClient.from('universities').upsert([{
                    id: found.id,
                    name: found.name || 'جامعة',
                    notes: found.notes || '',
                  }], { onConflict: 'id' });
                  repaired = true;
                }
              }
            }
          } catch (e) {
            console.warn('[Supabase] Failed auto-syncing university for FK:', e);
          }
        }
        if (repaired) continue;

        let fixedFk = false;
        // Only optional links may be dropped. Never null driver_id or vehicle_id: the
        // row would then belong to nobody and disappear from that driver's account.
        const nullCandidateKeys = ['university_id', 'wallet_transaction_id'];
        for (const fk of nullCandidateKeys) {
          if (currentPayload[fk] !== null && currentPayload[fk] !== undefined) {
            console.warn(`[Supabase] Foreign key issue on ${fk} in table ${tableName}. Retrying with null...`);
            currentPayload[fk] = null;
            fixedFk = true;
          }
        }
        if (fixedFk) continue;
      }

      // If error is JSON object requested or empty select (PGRST116), insert actually completed
      if (res.error.code === 'PGRST116') {
        resetSupabaseOffline();
        return { data: currentPayload as T, error: null };
      }

      // If select failed or RLS blocks select representation, try plain upsert without .select()
      try {
        const plainInsert = await activeClient.from(tableName).upsert([currentPayload], { onConflict: 'id' });
        if (!plainInsert.error) {
          resetSupabaseOffline();
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('marsilia_sync_success', { detail: { table: tableName, operation: 'insert' } }));
          }
          return { data: currentPayload as T, error: null };
        }
      } catch {
        // continue
      }

      if (isTableMissingError(res.error)) {
        markTableMissing(tableName);
        console.warn(`[Supabase] Table '${tableName}' does not exist in schema cache. Using local offline storage.`);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('marsilia_sync_error', {
            detail: { table: tableName, operation: 'insert', message: 'في جدول ناقص في قاعدة البيانات. متشغّلش ملف السكيما الكامل لو المشروع شغال؛ كلّم صاحب المنظومة.' }
          }));
        }
        return { data: null, error: res.error };
      }

      if (isNetworkOrFetchError(res.error)) {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        markSupabaseOffline();
        console.warn(`[Supabase] Network/fetch unreachable during insert. Switched to offline mode.`);
        enqueueWrite({ table: tableName, op: 'insert', payload: currentPayload, error: res.error });
        return { data: null, error: res.error };
      }

      if (typeof window !== 'undefined' && res.error) {
        window.dispatchEvent(new CustomEvent('marsilia_sync_error', {
          detail: { table: tableName, operation: 'insert', message: arabicUserError(res.error, 'خطأ أثناء الحفظ في السحابة. البيانات على الجهاز.') }
        }));
      }

      return { data: null, error: res.error };
    } catch (err: any) {
      if (isNetworkOrFetchError(err)) {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        markSupabaseOffline();
        console.warn(`[Supabase] Network error during insert.`);
        enqueueWrite({ table: tableName, op: 'insert', payload: currentPayload, error: err });
      }
      return { data: null, error: err };
    }
  }

  return { data: null, error: new Error('Exceeded max retry attempts') };
}

/**
 * Safe update wrapper that automatically detects missing columns (PGRST204)
 * or missing tables (PGRST205) and handles graceful fallbacks.
 */
export async function safeSupabaseUpdate<T = any>(
  tableName: string,
  id: string,
  updates: Record<string, any>
): Promise<{ data: T | null; error: any }> {
  const activeClient = getSupabase() || supabase;
  if (!activeClient || isTableMissing(tableName)) {
    return { data: null, error: new Error(`Table ${tableName} not available or unconfigured`) };
  }

  const currentUpdates: Record<string, any> = {};
  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined) {
      if ((k === 'university_id' || k === 'wallet_transaction_id') && v === '') {
        currentUpdates[k] = null;
      } else {
        currentUpdates[k] = v;
      }
    }
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await activeClient.from(tableName).update(currentUpdates).eq('id', id).select();
      if (!res.error) {
        resetSupabaseOffline();
        const row = Array.isArray(res.data) && res.data.length > 0 ? res.data[0] : (currentUpdates as unknown as T);
        return { data: row as T, error: null };
      }

      if (res.error.code === 'PGRST204') {
        const match = res.error.message?.match(/Could not find the '([^']+)' column/);
        if (match && match[1]) {
          console.warn(`[Supabase] Column '${match[1]}' missing in table '${tableName}'. Retrying update without it...`);
          delete currentUpdates[match[1]];
          continue;
        }
      }

      if (res.error.code === 'PGRST116') {
        resetSupabaseOffline();
        return { data: currentUpdates as unknown as T, error: null };
      }

      // Fallback update without select if select fails
      try {
        const plainUpdate = await activeClient.from(tableName).update(currentUpdates).eq('id', id);
        if (!plainUpdate.error) {
          resetSupabaseOffline();
          return { data: currentUpdates as unknown as T, error: null };
        }
      } catch {
        // continue
      }

      if (isTableMissingError(res.error)) {
        markTableMissing(tableName);
        console.warn(`[Supabase] Table '${tableName}' does not exist in schema cache. Using local offline storage.`);
        return { data: null, error: res.error };
      }

      if (isNetworkOrFetchError(res.error)) {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        markSupabaseOffline();
        console.warn(`[Supabase] Network/fetch unreachable during update.`);
        enqueueWrite({ table: tableName, op: 'update', payload: currentUpdates, targetId: id, error: res.error });
        return { data: null, error: res.error };
      }

      return { data: null, error: res.error };
    } catch (err: any) {
      if (isNetworkOrFetchError(err)) {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        markSupabaseOffline();
        console.warn(`[Supabase] Network error during update.`);
        enqueueWrite({ table: tableName, op: 'update', payload: currentUpdates, targetId: id, error: err });
      }
      return { data: null, error: err };
    }
  }

  return { data: null, error: new Error('Exceeded max retry attempts') };
}

/**
 * Safe delete wrapper that executes deletion in Supabase and handles network recovery.
 */
export async function safeSupabaseDelete(
  tableName: string,
  id: string
): Promise<{ success: boolean; error: any }> {
  const activeClient = getSupabase() || supabase;
  if (!activeClient || isTableMissing(tableName)) {
    return { success: false, error: new Error(`Table ${tableName} not available`) };
  }
  resetSupabaseOffline();

  // Cascade unlinking before delete to prevent foreign key errors (23503)
  try {
    if (tableName === 'drivers') {
      await Promise.allSettled([
        activeClient.from('vehicles').update({ driver_id: null }).eq('driver_id', id),
        activeClient.from('operations').update({ driver_id: null }).eq('driver_id', id),
        activeClient.from('driver_expenses').update({ driver_id: null }).eq('driver_id', id),
        activeClient.from('driver_payments').delete().eq('driver_id', id),
        activeClient.from('wallet_transactions').update({ driver_id: null }).eq('driver_id', id),
      ]);
    } else if (tableName === 'vehicles') {
      await Promise.allSettled([
        activeClient.from('operations').update({ vehicle_id: null }).eq('vehicle_id', id),
        activeClient.from('maintenance').update({ vehicle_id: null }).eq('vehicle_id', id),
        activeClient.from('driver_expenses').update({ vehicle_id: null }).eq('vehicle_id', id),
        activeClient.from('hotel_vehicle_expenses').update({ vehicle_id: null }).eq('vehicle_id', id),
      ]);
    } else if (tableName === 'universities') {
      await Promise.allSettled([
        activeClient.from('operations').update({ university_id: null }).eq('university_id', id),
      ]);
    }
  } catch (unlinkErr) {
    console.warn('[Supabase] Notice unlinking foreign keys prior to delete:', unlinkErr);
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await activeClient.from(tableName).delete().eq('id', id).select('id');
      if (!res.error) {
        // PostgREST reports no error when RLS silently deletes zero rows.
        // Confirm the row is actually gone before calling the delete done.
        if (!Array.isArray(res.data) || res.data.length === 0) {
          const check = await activeClient.from(tableName).select('id').eq('id', id).limit(1);
          if (!check.error && Array.isArray(check.data) && check.data.length > 0) {
            return {
              success: false,
              error: new Error('السحابة رفضت الحذف، السطر لسه موجود هناك'),
            };
          }
        }
        resetSupabaseOffline();
        return { success: true, error: null };
      }
      if (isNetworkOrFetchError(res.error)) {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        markSupabaseOffline();
        enqueueWrite({ table: tableName, op: 'delete', targetId: id, error: res.error });
      }
      return { success: false, error: res.error };
    } catch (err) {
      if (isNetworkOrFetchError(err)) {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
        markSupabaseOffline();
        enqueueWrite({ table: tableName, op: 'delete', targetId: id, error: err });
      }
      return { success: false, error: err };
    }
  }

  return { success: false, error: new Error('Exceeded retry attempts') };
}

/**
 * The database schema lives in exactly one place: supabase_schema.sql at the
 * repository root. It is deliberately NOT embedded in the app, so no copyable
 * SQL in the browser can reopen the database. An admin runs that file once
 * at setup on a new, empty project only: it starts with a FULL RESET, so
 * re-running it on a live project wipes its data. Later changes ship as
 * small incremental migration files instead.
 */
export const SUPABASE_SCHEMA_FILE = 'supabase_schema.sql';
