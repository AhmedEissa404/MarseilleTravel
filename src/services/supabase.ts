import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { normalizeArabicText } from '../utils/arabic';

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
        lastError: error?.message || error?.details || String(error),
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
      'invoices',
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
          return { name: table, exists: false, error: error.message };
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
            detail: { table: tableName, operation: 'insert', message: `الجدول '${tableName}' غير موجود في Supabase. يرجى تشغيل كود SQL.` }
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
          detail: { table: tableName, operation: 'insert', message: res.error.message || 'خطأ أثناء الحفظ في Supabase' }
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
        activeClient.from('invoices').update({ vehicle_id: null }).eq('vehicle_id', id),
        activeClient.from('driver_expenses').update({ vehicle_id: null }).eq('vehicle_id', id),
        activeClient.from('hotel_vehicle_expenses').update({ vehicle_id: null }).eq('vehicle_id', id),
        activeClient.from('hotel_fuel_records').update({ vehicle_id: null }).eq('vehicle_id', id),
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
      const res = await activeClient.from(tableName).delete().eq('id', id);
      if (!res.error) {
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
 * Migration SQL to remove any restrictive foreign key constraints that prevent saving
 * records when drivers or vehicles haven't been synchronized yet.
 */
export const FIX_FOREIGN_KEYS_SQL = `-- Run this in Supabase SQL Editor to remove foreign key blockers:
alter table if exists operations drop constraint if exists operations_driver_id_fkey;
alter table if exists operations drop constraint if exists operations_vehicle_id_fkey;
alter table if exists operations drop constraint if exists operations_university_id_fkey;
alter table if exists driver_expenses drop constraint if exists driver_expenses_driver_id_fkey;
alter table if exists driver_expenses drop constraint if exists driver_expenses_vehicle_id_fkey;
alter table if exists maintenance drop constraint if exists maintenance_vehicle_id_fkey;
alter table if exists invoices drop constraint if exists invoices_vehicle_id_fkey;
alter table if exists wallet_transactions drop constraint if exists wallet_transactions_driver_id_fkey;
alter table if exists driver_payments drop constraint if exists driver_payments_driver_id_fkey;
alter table if exists driver_payments drop constraint if exists driver_payments_wallet_transaction_id_fkey;
alter table if exists vehicles drop constraint if exists vehicles_driver_id_fkey;
alter table if exists vehicles drop constraint if exists vehicles_university_id_fkey;

-- Make workshop column optional in maintenance
alter table if exists maintenance alter column workshop drop not null;
alter table if exists maintenance alter column workshop set default '';
`;

/**
 * Migration that adds the weekly settlements table to a project created before it
 * existed. Safe to run more than once.
 */
export const WEEKLY_SETTLEMENTS_SQL = `-- Run this once in the Supabase SQL Editor:
create table if not exists weekly_settlements (
  id text primary key default gen_random_uuid()::text,
  driver_id text not null,
  start_date date not null,
  end_date date not null,
  settled_at text default '',
  gross_due numeric default 0,
  advances_deducted numeric default 0,
  advances_carried_over numeric default 0,
  net_paid numeric default 0,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

create index if not exists idx_weekly_settlements_driver on weekly_settlements(driver_id);
create index if not exists idx_weekly_settlements_range on weekly_settlements(start_date, end_date);

alter table if exists weekly_settlements enable row level security;
`;

/**
 * Complete SQL Migration script for Marsilia Travel.
 * Clean, flexible schema without strict foreign key constraints so records never fail to save.
 */
export const SUPABASE_SQL_SCHEMA = `-- ==============================================================================
-- سكيما قاعدة بيانات مارسيليا ترافيل المتكاملة في Supabase (Marsilia Travel Schema)
-- ملف شامل ومدمج لكافة جداول وحقول وإعدادات وسياسات الأمان والفهارس في النظام
-- متوافق تماماً مع كود المشروع وآخر تحديثات الزيت بالجركن وحجم الجركن (كبير/صغير)
-- ==============================================================================

-- تفعيل إضافات الـ UUID والتشفير
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- ==============================================================================
-- تنظيف الجداول الملغاة أو القديمة غير المستخدمة
-- ==============================================================================
DROP TABLE IF EXISTS oil_entries CASCADE;

-- ==============================================================================
-- 1. جدول الجامعات وخطوط العمل (universities)
-- ==============================================================================
create table if not exists universities (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 2. جدول السائقين (drivers)
-- ==============================================================================
create table if not exists drivers (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  phone text default '',
  default_vehicle_id text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 3. جدول أسطول السيارات (vehicles)
-- ==============================================================================
create table if not exists vehicles (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  plate_number text default '',
  driver_id text default '',
  university_id text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 4. جدول التشغيل اليومي لسيارات الجامعة (operations)
-- ==============================================================================
create table if not exists operations (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  driver_id text not null,
  vehicle_id text not null,
  university_id text default '',
  operation_type text not null default 'university',
  description text default '',
  fuel_liters numeric default 0,
  oil_jerricans text default '', -- الزيت بالجركن (1 = 1 جركن)
  oil_liters text default '', -- للتوافق مع البيانات السابقة
  oil_size text default 'large', -- حجم جركن الزيت: large (كبير) أو small (صغير)
  fuel_price_per_liter numeric default 0,
  fuel_smoke_per_liter numeric default 0, -- دخان لكل لتر
  operation_amount numeric not null default 0,
  driver_amount numeric not null default 0,
  toll_amount numeric not null default 0,
  net_operation numeric not null default 0,
  is_settled boolean default false, -- هل حساب هذا اليوم خالص (علامة الصح)
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 5. جدول مصاريف السائقين من جيبهم (driver_expenses)
-- ==============================================================================
create table if not exists driver_expenses (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  driver_id text not null,
  vehicle_id text not null,
  category text default '',
  description text default '',
  amount numeric not null default 0,
  receipt_url text default '',
  status text default 'pending', -- 'pending' أو 'approved' أو 'rejected' أو 'paid'
  is_paid boolean default false,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 6. جدول الصيانة وورش الإصلاح (maintenance)
-- ==============================================================================
create table if not exists maintenance (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  vehicle_id text not null,
  workshop text default '',
  type text default '',
  description text default '',
  amount numeric not null default 0,
  invoice_url text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 7. جدول الفواتير ومطالبات الجهات (invoices)
-- ==============================================================================
create table if not exists invoices (
  id text primary key default gen_random_uuid()::text,
  invoice_number text default '',
  date date not null,
  due_date date,
  client_name text default '',
  client_type text default 'university',
  workshop text default '',
  vehicle_id text default '',
  description text default '',
  amount numeric default 0,
  total_amount numeric default 0,
  paid_amount numeric default 0,
  remaining_amount numeric default 0,
  invoice_image_url text default '',
  status text default 'unpaid',
  paid_at timestamp with time zone,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 8. جدول الخزينة والمحفظة النقدية - فودافون كاش (wallet_transactions)
-- ==============================================================================
create table if not exists wallet_transactions (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  type text not null default 'in', -- 'in' أو 'out' أو 'إضافة' أو 'سحب' أو 'خصم'
  category text default '',
  amount numeric not null default 0,
  description text default '',
  recipient_or_source text default '',
  driver_id text default '',
  balance_after numeric default 0,
  order_seq integer default 0,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 9. جدول دفعات وقبض وسلف السائقين (driver_payments)
-- ==============================================================================
create table if not exists driver_payments (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  driver_id text not null,
  amount numeric not null default 0,
  payment_method text default 'نقدي',
  wallet_transaction_id text default '',
  description text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 9.b جدول الحسابات الأسبوعية المحفوظة (weekly_settlements)
-- ==============================================================================
create table if not exists weekly_settlements (
  id text primary key default gen_random_uuid()::text,
  driver_id text not null,
  start_date date not null,
  end_date date not null,
  settled_at text default '',
  gross_due numeric default 0,
  advances_deducted numeric default 0,
  advances_carried_over numeric default 0,
  net_paid numeric default 0,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

create index if not exists idx_weekly_settlements_driver on weekly_settlements(driver_id);
create index if not exists idx_weekly_settlements_range on weekly_settlements(start_date, end_date);

-- ==============================================================================
-- 10. جدول شغل الفنادق - حساب الأيام واليوميات والعمال (hotel_work)
-- ==============================================================================
create table if not exists hotel_work (
  id text primary key default gen_random_uuid()::text,
  worker_name text not null,
  driver_id text default '',
  hotel_name text not null,
  vehicle_name text default '',
  start_date date not null,
  end_date date not null,
  days_count numeric not null default 1,
  daily_rate numeric not null default 0,
  monthly_salary numeric default 0,
  calculation_mode text default 'daily', -- 'daily' أو 'monthly'
  total_amount numeric not null default 0,
  payout_date date,
  paid_amount numeric not null default 0,
  remaining_amount numeric not null default 0,
  status text not null default 'pending', -- 'pending' أو 'partially_paid' أو 'paid'
  is_vacation boolean default false,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 11. جدول تفويل الجاز والسولار لشغل الفنادق (hotel_fuel)
-- ==============================================================================
create table if not exists hotel_fuel (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  worker_name text not null,
  driver_id text default '',
  hotel_name text default '',
  vehicle_name text default '',
  fuel_liters numeric not null default 0,
  fuel_price_per_liter numeric default 0,
  fuel_smoke_per_liter numeric default 0,
  fuel_smoke_amount numeric default 0,
  total_cost numeric not null default 0,
  paid_by text default 'نقدي',
  station_name text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 12. جدول مصاريف وطلبات سيارات الفنادق (hotel_vehicle_expenses)
-- ==============================================================================
create table if not exists hotel_vehicle_expenses (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  hotel_name text not null,
  vehicle_id text default '',
  vehicle_name text not null,
  driver_id text default '',
  driver_name text default '',
  expense_type text default 'صيانة / طلبات',
  description text not null default '',
  amount numeric not null default 0,
  paid_by text default 'عهدة الفندق',
  receipt_url text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 13. حساب البنزينة ومحطة الوقود (Gas Station Accounting)
-- ==============================================================================

-- أ) إعدادات ورصيد المحطة السابق وأسعار السولار والزيوت
create table if not exists fuel_station_settings (
  id text primary key default 'default',
  station_name text not null default 'محطة موبيل اجا',
  opening_balance numeric not null default 0,
  opening_balance_date date default '2026-10-10',
  fuel_price_per_liter numeric not null default 20.5,
  smoke_price_per_liter numeric default 0.20,
  oil_price_per_jerrican numeric default 0,
  oil_price_small_jerrican numeric default 0,
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- ب) دفعات وسداد المحطة
create table if not exists fuel_station_payments (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  amount numeric not null default 0,
  payment_method text default 'كاش عن طريق احمد',
  details text default '',
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ج) استهلاك جراكن الزيت للسيارات من المحطة
create table if not exists fuel_station_oil_entries (
  id text primary key default gen_random_uuid()::text,
  date date not null,
  vehicle_id text not null,
  driver_id text default '',
  jerricans_count numeric not null default 0,
  oil_size text default 'large', -- large (كبير) أو small (صغير)
  price_per_jerrican numeric not null default 0,
  total_price numeric not null default 0,
  notes text default '',
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 14. جدول سجلات المزامنة السحابية اليومية (sync_logs)
-- ==============================================================================
create table if not exists sync_logs (
  id text primary key,
  sync_type text not null default 'google_drive_daily',
  target_folder text default '',
  month text not null,
  total_records integer default 0,
  status text not null default 'success',
  details jsonb default '{}'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- 15. جدول إعدادات التطبيق العامة (app_settings)
-- ==============================================================================
create table if not exists app_settings (
  key text primary key,
  value text default '',
  updated_at timestamp with time zone default timezone('utc'::text, now())
);

-- ==============================================================================
-- ترقية تلقائية للجداول القائمة (Automatic Schema Migration)
-- لضمان إضافة أي حقول جديدة لقواعد البيانات الحالية دون فقدان أي بيانات سابقة
-- ==============================================================================

-- 1. ترقية وتوافق أعمدة الزيت في جدول operations
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'operations' AND column_name = 'oil_liters'
    ) AND NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'operations' AND column_name = 'oil_jerricans'
    ) THEN
        ALTER TABLE operations RENAME COLUMN oil_liters TO oil_jerricans;
    END IF;

    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.columns 
        WHERE table_name = 'operations' AND column_name = 'oil_jerricans'
    ) THEN
        ALTER TABLE operations ADD COLUMN oil_jerricans text DEFAULT '';
    END IF;
END $$;

alter table if exists operations add column if not exists oil_liters text default '';
alter table if exists operations add column if not exists oil_size text default 'large';
alter table if exists operations add column if not exists fuel_smoke_per_liter numeric default 0;
alter table if exists operations add column if not exists fuel_price_per_liter numeric default 0;
alter table if exists operations add column if not exists toll_amount numeric default 0;
alter table if exists operations add column if not exists net_operation numeric default 0;
alter table if exists operations add column if not exists is_settled boolean default false;
alter table if exists operations add column if not exists university_id text default '';
alter table if exists operations add column if not exists operation_type text default 'university';
alter table if exists operations add column if not exists notes text default '';

-- 2. ترقية السائقين والسيارات
alter table if exists drivers add column if not exists phone text default '';
alter table if exists drivers add column if not exists default_vehicle_id text default '';
alter table if exists drivers add column if not exists notes text default '';

alter table if exists vehicles add column if not exists plate_number text default '';
alter table if exists vehicles add column if not exists driver_id text default '';
alter table if exists vehicles add column if not exists university_id text default '';
alter table if exists vehicles add column if not exists notes text default '';

-- 3. ترقية مصاريف السائقين والصيانة
alter table if exists driver_expenses add column if not exists category text default '';
alter table if exists driver_expenses add column if not exists receipt_url text default '';
alter table if exists driver_expenses add column if not exists status text default 'pending';
alter table if exists driver_expenses add column if not exists is_paid boolean default false;
alter table if exists driver_expenses add column if not exists notes text default '';

alter table if exists maintenance add column if not exists workshop text default '';
alter table if exists maintenance add column if not exists type text default '';
alter table if exists maintenance add column if not exists invoice_url text default '';
alter table if exists maintenance add column if not exists notes text default '';

-- 4. ترقية الفواتير والخزينة والدفعات
alter table if exists invoices add column if not exists invoice_number text default '';
alter table if exists invoices add column if not exists due_date date;
alter table if exists invoices add column if not exists client_name text default '';
alter table if exists invoices add column if not exists client_type text default 'university';
alter table if exists invoices alter column client_type set default 'university';
alter table if exists invoices add column if not exists workshop text default '';
alter table if exists invoices add column if not exists vehicle_id text default '';
alter table if exists invoices add column if not exists total_amount numeric default 0;
alter table if exists invoices add column if not exists paid_amount numeric default 0;
alter table if exists invoices add column if not exists remaining_amount numeric default 0;
alter table if exists invoices add column if not exists invoice_image_url text default '';
alter table if exists invoices add column if not exists status text default 'unpaid';
alter table if exists invoices add column if not exists paid_at timestamp with time zone;
alter table if exists invoices add column if not exists notes text default '';

alter table if exists wallet_transactions add column if not exists category text default '';
alter table if exists wallet_transactions add column if not exists recipient_or_source text default '';
alter table if exists wallet_transactions add column if not exists driver_id text default '';
alter table if exists wallet_transactions add column if not exists balance_after numeric default 0;
alter table if exists wallet_transactions add column if not exists order_seq integer default 0;
alter table if exists wallet_transactions add column if not exists notes text default '';

alter table if exists driver_payments add column if not exists payment_method text default 'نقدي';
alter table if exists driver_payments add column if not exists wallet_transaction_id text default '';
alter table if exists driver_payments add column if not exists description text default '';
alter table if exists driver_payments add column if not exists notes text default '';

-- 5. ترقية جداول الفنادق
alter table if exists hotel_work add column if not exists driver_id text default '';
alter table if exists hotel_work add column if not exists vehicle_name text default '';
alter table if exists hotel_work add column if not exists monthly_salary numeric default 0;
alter table if exists hotel_work add column if not exists calculation_mode text default 'daily';
alter table if exists hotel_work add column if not exists payout_date date;
alter table if exists hotel_work add column if not exists is_vacation boolean default false;
alter table if exists hotel_work add column if not exists notes text default '';

alter table if exists hotel_fuel add column if not exists driver_id text default '';
alter table if exists hotel_fuel add column if not exists hotel_name text default '';
alter table if exists hotel_fuel add column if not exists vehicle_name text default '';
alter table if exists hotel_fuel add column if not exists fuel_price_per_liter numeric default 0;
alter table if exists hotel_fuel add column if not exists fuel_smoke_per_liter numeric default 0;
alter table if exists hotel_fuel add column if not exists fuel_smoke_amount numeric default 0;
alter table if exists hotel_fuel add column if not exists paid_by text default 'نقدي';
alter table if exists hotel_fuel add column if not exists station_name text default '';
alter table if exists hotel_fuel add column if not exists notes text default '';

alter table if exists hotel_vehicle_expenses add column if not exists vehicle_id text default '';
alter table if exists hotel_vehicle_expenses add column if not exists driver_id text default '';
alter table if exists hotel_vehicle_expenses add column if not exists driver_name text default '';
alter table if exists hotel_vehicle_expenses add column if not exists paid_by text default 'عهدة الفندق';
alter table if exists hotel_vehicle_expenses add column if not exists receipt_url text default '';
alter table if exists hotel_vehicle_expenses add column if not exists notes text default '';

-- 6. ترقية جدول إعدادات ومحطة البنزين والزيوت
alter table if exists fuel_station_settings add column if not exists smoke_price_per_liter numeric default 0.20;
alter table if exists fuel_station_settings add column if not exists oil_price_small_jerrican numeric default 0;
alter table if exists fuel_station_settings alter column opening_balance set default 0;

alter table if exists fuel_station_oil_entries add column if not exists oil_size text default 'large';
alter table if exists fuel_station_oil_entries add column if not exists driver_id text default '';
alter table if exists fuel_station_oil_entries add column if not exists notes text default '';

-- ==============================================================================
-- فك القيود المعطلة (Foreign Keys & Check Constraints)
-- يمنع حدوث أي أخطاء أثناء الحفظ أو الحذف أو التعديل حتى مع عدم وجود تسلسل مسبق
-- ==============================================================================
alter table if exists operations drop constraint if exists operations_driver_id_fkey;
alter table if exists operations drop constraint if exists operations_vehicle_id_fkey;
alter table if exists operations drop constraint if exists operations_university_id_fkey;
alter table if exists driver_expenses drop constraint if exists driver_expenses_driver_id_fkey;
alter table if exists driver_expenses drop constraint if exists driver_expenses_vehicle_id_fkey;
alter table if exists maintenance drop constraint if exists maintenance_vehicle_id_fkey;
alter table if exists invoices drop constraint if exists invoices_vehicle_id_fkey;
alter table if exists wallet_transactions drop constraint if exists wallet_transactions_driver_id_fkey;
alter table if exists driver_payments drop constraint if exists driver_payments_driver_id_fkey;
alter table if exists driver_payments drop constraint if exists driver_payments_wallet_transaction_id_fkey;
alter table if exists vehicles drop constraint if exists vehicles_driver_id_fkey;
alter table if exists vehicles drop constraint if exists vehicles_university_id_fkey;
alter table if exists fuel_station_oil_entries drop constraint if exists fuel_station_oil_entries_vehicle_id_fkey;
alter table if exists fuel_station_oil_entries drop constraint if exists fuel_station_oil_entries_driver_id_fkey;

alter table if exists wallet_transactions drop constraint if exists wallet_transactions_type_check;
alter table if exists operations drop constraint if exists operations_operation_type_check;
alter table if exists invoices drop constraint if exists invoices_status_check;
alter table if exists driver_payments drop constraint if exists driver_payments_payment_method_check;
alter table if exists hotel_work drop constraint if exists hotel_work_status_check;

-- فك قيود NOT NULL الصارمة على الحقول الاختيارية القديمة
alter table if exists drivers alter column phone drop not null;
alter table if exists vehicles alter column plate_number drop not null;
alter table if exists maintenance alter column workshop drop not null;
alter table if exists maintenance alter column type drop not null;
alter table if exists invoices alter column workshop drop not null;
alter table if exists wallet_transactions alter column recipient_or_source drop not null;
alter table if exists driver_payments alter column payment_method drop not null;
alter table if exists driver_payments alter column description drop not null;

-- ==============================================================================
-- الفهارس لسرعة البحث وتصفية التقارير (Performance Indexes)
-- ==============================================================================
create index if not exists idx_operations_date on operations(date);
create index if not exists idx_operations_date_desc on operations(date desc, created_at desc);
create index if not exists idx_operations_driver on operations(driver_id);
create index if not exists idx_operations_driver_date on operations(driver_id, date desc);
create index if not exists idx_operations_vehicle on operations(vehicle_id);
create index if not exists idx_operations_vehicle_date on operations(vehicle_id, date desc);

create index if not exists idx_driver_expenses_date on driver_expenses(date);
create index if not exists idx_driver_expenses_driver on driver_expenses(driver_id);
create index if not exists idx_driver_expenses_driver_date on driver_expenses(driver_id, date desc);

create index if not exists idx_maintenance_date on maintenance(date);
create index if not exists idx_maintenance_vehicle on maintenance(vehicle_id);
create index if not exists idx_maintenance_vehicle_date on maintenance(vehicle_id, date desc);

create index if not exists idx_invoices_date on invoices(date);
create index if not exists idx_invoices_vehicle on invoices(vehicle_id);

create index if not exists idx_wallet_date on wallet_transactions(date);
create index if not exists idx_wallet_date_desc on wallet_transactions(date desc, created_at desc);
create index if not exists idx_wallet_type on wallet_transactions(type);

create index if not exists idx_driver_payments_driver on driver_payments(driver_id);
create index if not exists idx_driver_payments_driver_date on driver_payments(driver_id, date desc);

create index if not exists idx_hotel_work_dates on hotel_work(start_date, end_date);
create index if not exists idx_hotel_work_worker on hotel_work(worker_name);
create index if not exists idx_hotel_fuel_date on hotel_fuel(date);
create index if not exists idx_hotel_vehicle_expenses_date on hotel_vehicle_expenses(date);

create index if not exists idx_fuel_station_payments_date on fuel_station_payments(date);
create index if not exists idx_fuel_station_oil_date on fuel_station_oil_entries(date);
create index if not exists idx_fuel_station_oil_vehicle on fuel_station_oil_entries(vehicle_id);

-- ==============================================================================
-- سياسات الأمان والحماية (Row Level Security - RLS)
-- تفعيل RLS وسماح كامل بعمليات التطبيق مع الحفاظ على الأمان
-- ==============================================================================
alter table if exists universities enable row level security;
alter table if exists drivers enable row level security;
alter table if exists vehicles enable row level security;
alter table if exists operations enable row level security;
alter table if exists driver_expenses enable row level security;
alter table if exists maintenance enable row level security;
alter table if exists invoices enable row level security;
alter table if exists wallet_transactions enable row level security;
alter table if exists driver_payments enable row level security;
alter table if exists weekly_settlements enable row level security;
alter table if exists hotel_work enable row level security;
alter table if exists hotel_fuel enable row level security;
alter table if exists hotel_vehicle_expenses enable row level security;
alter table if exists fuel_station_settings enable row level security;
alter table if exists fuel_station_payments enable row level security;
alter table if exists fuel_station_oil_entries enable row level security;
alter table if exists sync_logs enable row level security;
alter table if exists app_settings enable row level security;

-- الجداول هنا مقفولة (RLS مفعّل بدون أي سياسة).
-- الوصول نفسه معرّف في ملفين منفصلين في مجلد supabase:
--   01_access_control_additive.sql  ثم  02_access_control_policies.sql
-- من غير تشغيلهم، التطبيق مش هيشوف أي بيانات.

-- ==============================================================================
-- تعليقات توضيحية للأعمدة الرئيسية (Database Column Comments)
-- ==============================================================================
COMMENT ON COLUMN operations.oil_jerricans IS 'عدد جراكن الزيت المستهلكة في التشغيلة (جركن)';
COMMENT ON COLUMN operations.oil_size IS 'حجم جركن الزيت: large (كبير) أو small (صغير)';
COMMENT ON COLUMN fuel_station_settings.oil_price_small_jerrican IS 'سعر جركن الزيت الصغير في محطة الوقود';
COMMENT ON COLUMN fuel_station_settings.smoke_price_per_liter IS 'تكلفة دخان السولار لكل لتر';

-- ==============================================================================
-- كود سيارات الخارج (external_weekly_settlements)
-- ==============================================================================
create table if not exists external_weekly_settlements (
  id text primary key default 'current_week',
  title text not null default 'كشف حساب سيارات الخارج الأسبوعي',
  period text default '',
  week_start_date date,
  week_end_date date,
  days jsonb default '[]'::jsonb,
  owners jsonb default '[]'::jsonb,
  expenses jsonb default '[]'::jsonb,
  expenses_list jsonb default '[]'::jsonb,
  meetings_list jsonb default '[]'::jsonb,
  total_owners integer default 0,
  total_cars integer default 0,
  total_days integer default 0,
  grand_total_amount numeric default 0,
  total_expenses numeric default 0,
  grand_total_with_expenses numeric default 0,
  notes text default '',
  updated_at timestamp with time zone default timezone('utc'::text, now()),
  created_at timestamp with time zone default timezone('utc'::text, now())
);

-- سياسات الأمان والفهارس لجدول سيارات الخارج
alter table if exists external_weekly_settlements enable row level security;
create index if not exists idx_external_weekly_settlements_updated on external_weekly_settlements(updated_at desc);

COMMENT ON TABLE external_weekly_settlements IS 'كشف حساب وتصفية تشغيل سيارات الخارج الأسبوعي';

-- ==============================================================================
-- 18. فهارس تسريع الأداء والاستعلامات (Database Performance Optimization Indexes)
-- تسرع عمليات البحث والتصفية بحسب التواريخ والسائقين والسيارات
-- ==============================================================================
create index if not exists idx_operations_date_driver on operations(date desc, driver_id);
create index if not exists idx_operations_date_vehicle on operations(date desc, vehicle_id);
create index if not exists idx_operations_type_date on operations(operation_type, date desc);
create index if not exists idx_operations_is_settled on operations(is_settled, date desc);

create index if not exists idx_driver_expenses_date_driver on driver_expenses(date desc, driver_id);
create index if not exists idx_driver_expenses_status on driver_expenses(status, is_paid);

create index if not exists idx_driver_payments_date_driver on driver_payments(date desc, driver_id);

create index if not exists idx_wallet_transactions_date on wallet_transactions(date desc);

create index if not exists idx_maintenance_date_vehicle on maintenance(date desc, vehicle_id);
create index if not exists idx_fuel_station_payments_date on fuel_station_payments(date desc);
create index if not exists idx_fuel_station_oil_date on fuel_station_oil_entries(date desc, vehicle_id);
`;

export const SUPABASE_PERFORMANCE_INDEXES_SQL = `
-- ==============================================================================
-- فهارس تسريع الأداء والاستعلامات (Database Performance Indexes)
-- شغّل هذا الكود في Supabase SQL Editor لتحسين سرعة الجداول بدون التأثير على أي بيانات
-- ==============================================================================
create index if not exists idx_operations_date_driver on operations(date desc, driver_id);
create index if not exists idx_operations_date_vehicle on operations(date desc, vehicle_id);
create index if not exists idx_operations_type_date on operations(operation_type, date desc);
create index if not exists idx_operations_is_settled on operations(is_settled, date desc);

create index if not exists idx_driver_expenses_date_driver on driver_expenses(date desc, driver_id);
create index if not exists idx_driver_expenses_status on driver_expenses(status, is_paid);

create index if not exists idx_driver_payments_date_driver on driver_payments(date desc, driver_id);

create index if not exists idx_wallet_transactions_date on wallet_transactions(date desc);

create index if not exists idx_maintenance_date_vehicle on maintenance(date desc, vehicle_id);
create index if not exists idx_fuel_station_payments_date on fuel_station_payments(date desc);
create index if not exists idx_fuel_station_oil_date on fuel_station_oil_entries(date desc, vehicle_id);
`.trim();

