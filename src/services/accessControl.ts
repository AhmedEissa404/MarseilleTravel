import { getSupabase } from './supabase';
import { arabicUserError, logUserError } from './notify';
import { supervisorSetupErrorMessage } from '../utils/supervisorUsername';

/**
 * Per-person access control.
 *
 * The permissions themselves live in Supabase, in the `app_users` table: one row
 * per email, holding the list of screens that email may open. The app only reads
 * them. The database enforces them (row level security), so hiding a button here
 * is convenience, not security.
 *
 * Everything that needs to know "who may open what" goes through this file, so
 * the sidebar, the home tiles, the section guard and the admin screen can never
 * disagree with each other.
 */

/** The owner. Written into the database rule as well, so no table mistake can lock him out. */
export const OWNER_EMAIL = 'marseilletravel.a@gmail.com';

/** Where the last successful permission read is remembered, so a phone with no signal still opens. */
export const ACCESS_CACHE_KEY = 'marsilia_access_cache';
// One week: long enough for a phone with no signal to keep working through
// a working week, short enough that a revoked account does not keep opening
// screens for a month. The cache is only ever used when the cloud could not
// be reached at all — a successful "no row" answer (deleted/revoked user)
// never falls back to it, and sign-out/user-switch purge it (Batch 1).
export const ACCESS_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface AccessSectionDef {
  id: string;
  label: string;
}

/**
 * The screens that can be granted. Ordered the way he sees them in the app, not
 * alphabetically, so the admin screen reads like the sidebar.
 * `home` is not here: everybody who can sign in can open the home screen.
 */
export const ACCESS_SECTION_GROUPS: { title: string; sections: AccessSectionDef[] }[] = [
  {
    title: 'التشغيل',
    sections: [
      { id: 'universities', label: 'تشغيل مارسيليا' },
      { id: 'trip_booking', label: 'حجز الرحلات' },
      { id: 'external_weekly', label: 'سيارات الخارج' },
      { id: 'supervisor', label: 'مسح كارنيهات الطلاب' },
    ],
  },
  {
    title: 'الحسابات',
    sections: [
      { id: 'driver_expenses', label: 'مصاريف السائقين' },
      { id: 'weekly_settlements', label: 'الحسابات الأسبوعية' },
      { id: 'wallet', label: 'المحفظة' },
      { id: 'fuel_station', label: 'حساب البنزينة' },
    ],
  },
  {
    title: 'الأسطول والتقارير',
    sections: [
      { id: 'drivers', label: 'السائقين والسيارات' },
      { id: 'maintenance', label: 'الصيانة' },
      { id: 'hotels', label: 'الفنادق' },
      { id: 'reports', label: 'التقارير' },
    ],
  },
  {
    title: 'المنظومة',
    sections: [{ id: 'settings', label: 'الإعدادات' }],
  },
];

/**
 * Screens the owner keeps to himself. They are deliberately not in
 * ACCESS_SECTION_GROUPS, so the permissions screen never offers them to anyone
 * else, and the database refuses them to anyone else too.
 */
export const ADMIN_ONLY_SECTION_IDS: string[] = [
  'audit_log',
  // The student ledger holds the money his collectors take, and he asked for it
  // to open for the owner's email and nobody else: not offered on the
  // permissions screen, not drawn on the home page, not reachable by URL.
  'student_dispatch',
];

export const ALL_SECTION_IDS: string[] = [
  ...ACCESS_SECTION_GROUPS.reduce<string[]>(
    (acc, group) => acc.concat(group.sections.map((s) => s.id)),
    []
  ),
  ...ADMIN_ONLY_SECTION_IDS,
];

/**
 * تشغيل مارسيليا is one grant in the permissions screen: ticking it opens
 * the operations tab and every tab inside it at once, so the owner never
 * ticks حجز الرحلات / الصيانة / الحسابات الأسبوعية / مصاريف السائقين / حساب البنزينة /
 * السائقين والسيارات
 * one by one. The ids stay separate in the database, so per-tab checks
 * and older partial grants keep working.
 */
export const OPERATIONS_SECTION_IDS: string[] = [
  'universities',
  'trip_booking',
  'maintenance',
  'weekly_settlements',
  'driver_expenses',
  'fuel_station',
  'drivers',
];

export function toggleSectionGrant(selected: string[], id: string): string[] {
  if (id === 'universities') {
    const allOn = OPERATIONS_SECTION_IDS.every((sectionId) => selected.includes(sectionId));
    if (allOn) return selected.filter((sectionId) => !OPERATIONS_SECTION_IDS.includes(sectionId));
    return [...selected, ...OPERATIONS_SECTION_IDS.filter((sectionId) => !selected.includes(sectionId))];
  }
  return selected.includes(id) ? selected.filter((sectionId) => sectionId !== id) : [...selected, id];
}

export function isSectionGrantOn(selected: string[], id: string): boolean {
  if (id === 'universities') {
    return OPERATIONS_SECTION_IDS.every((sectionId) => selected.includes(sectionId));
  }
  return selected.includes(id);
}

/** Granted ids as shown on an account row: the operations tabs collapse to one chip. */
export function displaySectionIds(selected: string[]): string[] {
  const shown: string[] = [];
  for (const id of selected) {
    if (OPERATIONS_SECTION_IDS.includes(id)) {
      if (!shown.includes('universities')) shown.push('universities');
    } else if (!shown.includes(id)) {
      shown.push(id);
    }
  }
  return shown;
}

export function sectionLabel(id: string): string {
  for (const group of ACCESS_SECTION_GROUPS) {
    const found = group.sections.find((s) => s.id === id);
    if (found) return found.label;
  }
  if (id === 'home') return 'الرئيسية';
  if (id === 'audit_log') return 'سجل التعديلات';
  if (id === 'student_dispatch') return 'اشتراكات الجامعة';
  return id;
}

export type AppUserRole = 'admin' | 'staff' | 'manager';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface AppUserRow {
  email: string;
  role: AppUserRole;
  sections: string[];
  active: boolean;
  approval_status?: ApprovalStatus;
  username?: string | null;
  account_type?: 'user' | 'supervisor';
  user_id: string | null;
  display_name: string | null;
  note: string | null;
  created_at?: string | null;
  last_seen_at?: string | null;
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  return normalizeEmail(email || '') === OWNER_EMAIL;
}

/** Supervisor scan page: owner/admin, or staff granted the supervisor section. */
export function canAccessSupervisor(row: AppUserRow | null): boolean {
  if (!row || !row.active || row.approval_status === 'pending' || row.approval_status === 'rejected') return false;
  if (isOwnerEmail(row.email) || row.role === 'admin') return true;
  return (row.sections || []).includes('supervisor');
}

/** Everybody can open the home screen; everything else is a grant. */
export function sectionsForAccess(row: AppUserRow | null): Set<string> {
  if (!row) return new Set(['home']);

  if (row.approval_status === 'pending' || row.approval_status === 'rejected' || !row.active) {
    return new Set(['home']);
  }
  // Manager (مدير): reports for the whole company, read-only. Nothing else
  // opens, whatever sections the row carries.
  if (row.role === 'manager') return new Set(['home']);
  const granted = new Set<string>(['home', ...(row.sections || [])]);
  if (row.role === 'admin') {
    ALL_SECTION_IDS.forEach((id) => granted.add(id));
  }

  // Owner-only screens are not a permission anybody can be given: they are
  // removed from every other account, even one that was granted them by hand.
  if (!isOwnerEmail(row.email)) {
    ADMIN_ONLY_SECTION_IDS.forEach((id) => granted.delete(id));
  }

  return granted;
}

// ---------------------------------------------------------------------------
// Offline memory of the last known permissions
// ---------------------------------------------------------------------------

interface AccessCacheEntry {
  email: string;
  role: AppUserRole;
  sections: string[];
  savedAt: number;
}

export function readAccessCache(): AccessCacheEntry | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(ACCESS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AccessCacheEntry;
    if (!parsed || typeof parsed.email !== 'string' || !Array.isArray(parsed.sections)) return null;
    if (typeof parsed.savedAt !== 'number' || parsed.savedAt > Date.now()) return null;
    if (parsed.role !== 'admin' && parsed.role !== 'staff' && parsed.role !== 'manager') return null;
    // Only sections the app actually knows; a tampered cache cannot invent
    // owner-only screens (sectionsForAccess strips those for non-owners too).
    parsed.sections = parsed.sections.filter(
      (id) => typeof id === 'string' && ALL_SECTION_IDS.includes(id)
    );
    return parsed;
  } catch {
    return null;
  }
}

export function writeAccessCache(email: string, role: AppUserRole, sections: string[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const entry: AccessCacheEntry = { email: normalizeEmail(email), role, sections: sections || [], savedAt: Date.now() };
    localStorage.setItem(ACCESS_CACHE_KEY, JSON.stringify(entry));
  } catch (err) {
    console.warn('[Access] Could not remember permissions on this device:', err);
  }
}

export function clearAccessCache(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ACCESS_CACHE_KEY);
  } catch {
    /* nothing to do */
  }
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

export type LoadAccessResult =
  | { ok: true; row: AppUserRow; source: 'cloud' | 'device' }
  | {
      ok: false;
      reason: 'no-row' | 'inactive' | 'pending' | 'rejected' | 'offline' | 'error';
      message: string;
      row?: AppUserRow;
    };

function rowFromCache(entry: AccessCacheEntry): AppUserRow {
  return {
    email: entry.email,
    role: entry.role === 'admin' || entry.role === 'manager' ? entry.role : 'staff',
    sections: entry.sections || [],
    active: true,
    user_id: null,
    display_name: null,
    note: null,
  };
}

/**
 * Reads the permissions for one signed-in email.
 *
 * If the network is down, the last good answer for this same email is used,
 * but only while it is fresh enough (7 days) and only when the cloud could
 * not be reached. A device that has never signed
 * in has nothing to fall back on and stays shut.
 */
export const ACCESS_QUERY_TIMEOUT_MS = 10000;

export async function loadMyAccess(email: string): Promise<LoadAccessResult> {
  const target = normalizeEmail(email);
  if (!target) return { ok: false, reason: 'error', message: 'لا يوجد بريد إلكتروني لهذا الحساب.' };

  const client = getSupabase();
  if (!client) {
    return { ok: false, reason: 'error', message: 'المنظومة غير مربوطة بقاعدة البيانات على هذا الجهاز.' };
  }

  let row: AppUserRow | null = null;
  let failureMessage = '';

  try {
    // A hung request on a weak connection must not leave the loader up for
    // ever: after the timeout this counts as "cloud unreachable", so the
    // device cache (and the owner fallback below) can still open the app.
    const { data, error } = await Promise.race([
      client
        .from('app_users')
        .select('email, role, sections, active, approval_status, username, user_id, display_name, note, created_at, last_seen_at')
        .eq('email', target)
        .maybeSingle(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('access query timeout')), ACCESS_QUERY_TIMEOUT_MS)
      ),
    ]);

    if (error) {
      failureMessage = error.message || 'تعذر قراءة صلاحيات هذا الحساب.';
    } else {
      row = (data as AppUserRow | null) || null;
    }
  } catch (err: any) {
    failureMessage = err?.message || 'تعذر الوصول إلى قاعدة البيانات.';
  }

  if (row) {
    if (isOwnerEmail(target)) {
      // The owner always opens everything, whatever the row says.
      row = { ...row, role: 'admin', active: true };
    }
    if (row.approval_status === 'pending') {
      return { ok: false, reason: 'pending', message: 'حسابك بانتظار موافقة صاحب المنظومة.', row };
    }
    if (row.approval_status === 'rejected') {
      return { ok: false, reason: 'rejected', message: 'طلب إنشاء الحساب اترفض. تواصل مع صاحب المنظومة.', row };
    }
    if (!row.active) {
      return { ok: false, reason: 'inactive', message: 'هذا الحساب موقوف. تواصل مع مسؤول المنظومة.', row };
    }
    writeAccessCache(target, row.role, row.sections || []);
    return { ok: true, row, source: 'cloud' };
  }

  // No row came back. The offline cache may only stand in when the cloud
  // could not be reached (failureMessage set). If the query succeeded and
  // there is simply no row, the account was never granted access or was
  // removed — the cache must not resurrect it.
  if (failureMessage) {
    const cached = readAccessCache();
    if (cached && cached.email === target && Date.now() - cached.savedAt < ACCESS_CACHE_MAX_AGE_MS) {
      return { ok: true, row: rowFromCache(cached), source: 'device' };
    }
  }

  if (isOwnerEmail(target)) {
    // The owner's row is seeded by the database. If it is missing, still let him in.
    const ownerRow: AppUserRow = {
      email: target,
      role: 'admin',
      sections: ALL_SECTION_IDS,
      active: true,
      user_id: null,
      display_name: null,
      note: null,
    };
    return { ok: true, row: ownerRow, source: 'device' };
  }

  if (failureMessage) {
    return {
      ok: false,
      reason: 'offline',
      message: 'مش قادرين نوصل للسحابة من الجهاز ده. افتح النت مرة واحدة وسجّل الدخول تاني.',
    };
  }

  return { ok: false, reason: 'no-row', message: 'الإيميل ده مش متسجل في المنظومة. تواصل مع مسؤول المنظومة.' };
}

/**
 * Touches last_seen_at so he can see who actually uses the system.
 *
 * A staff account may not write the people table, so this goes through a small
 * database function that can only ever touch the caller's own row. Best effort:
 * a failure here must never stop anybody from working.
 */
export async function touchLastSeen(_email: string): Promise<void> {
  const client = getSupabase();
  if (!client) return;
  try {
    await client.rpc('touch_last_seen');
  } catch {
    /* not important enough to report */
  }
}

// ---------------------------------------------------------------------------
// Managing people (admin screen)
// ---------------------------------------------------------------------------

export interface PeopleResult {
  ok: boolean;
  rows: AppUserRow[];
  message: string;
}

export async function listAppUsers(): Promise<PeopleResult> {
  const client = getSupabase();
  if (!client) return { ok: false, rows: [], message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  try {
    const { data, error } = await client
      .from('app_users')
      .select('email, role, sections, active, approval_status, username, user_id, display_name, note, created_at, last_seen_at')
      .order('created_at', { ascending: true });
    if (error) {
      logUserError('access.list', error);
      return { ok: false, rows: [], message: arabicUserError(error, 'تعذر تحميل قائمة الإيميلات. حاول تاني.') };
    }
    return { ok: true, rows: (data as AppUserRow[]) || [], message: '' };
  } catch (err: any) {
    logUserError('access.list', err);
    return { ok: false, rows: [], message: arabicUserError(err, 'تعذر تحميل قائمة الإيميلات. حاول تاني.') };
  }
}

export async function saveAppUser(input: {
  email: string;
  sections: string[];
  active?: boolean;
  displayName?: string | null;
}): Promise<{ ok: boolean; message: string }> {
  const client = getSupabase();
  if (!client) return { ok: false, message: 'المنظومة غير مربوطة بقاعدة البيانات.' };

  const email = normalizeEmail(input.email);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: 'اكتب إيميل صحيح.' };
  }
  if (isOwnerEmail(email)) {
    return { ok: false, message: 'إيميل صاحب المنظومة ثابت ومش بيتعدل من هنا.' };
  }

  const payload: Record<string, any> = {
    email,
    sections: input.sections,
    active: input.active !== false,
    approval_status: 'approved',
  };
  if (input.displayName !== undefined) payload.display_name = input.displayName;

  try {
    const { error } = await client.from('app_users').upsert(payload, { onConflict: 'email' });
    if (error) {
      if (error.code === '42501' || /row-level security|permission denied/i.test(error.message || '')) {
        return { ok: false, message: 'مش مسموح بتعديل الصلاحيات من الحساب ده.' };
      }
      logUserError('access.save', error);
      return { ok: false, message: arabicUserError(error, 'تعذر حفظ الإيميل. حاول تاني.') };
    }
    return { ok: true, message: 'تم الحفظ.' };
  } catch (err: any) {
    logUserError('access.save', err);
    return { ok: false, message: arabicUserError(err, 'تعذر حفظ الإيميل. حاول تاني.') };
  }
}

export async function removeAppUser(email: string): Promise<{ ok: boolean; message: string }> {
  const client = getSupabase();
  if (!client) return { ok: false, message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  const target = normalizeEmail(email);
  if (isOwnerEmail(target)) return { ok: false, message: 'إيميل صاحب المنظومة مش بيتحذف.' };
  try {
    const { error } = await client.from('app_users').delete().eq('email', target);
    if (error) {
      if (/وحيد/.test(error.message || '')) {
        return { ok: false, message: 'مينفعش تشيل آخر مدير.' };
      }
      logUserError('access.remove', error);
      return { ok: false, message: arabicUserError(error, 'تعذر حذف الإيميل. حاول تاني.') };
    }
    return { ok: true, message: 'تم الحذف.' };
  } catch (err: any) {
    logUserError('access.remove', err);
    return { ok: false, message: arabicUserError(err, 'تعذر حذف الإيميل. حاول تاني.') };
  }
}

export type SupervisorRequestStatus = ApprovalStatus;

/**
 * Live username availability for the supervisor sign-up form. Tri-state:
 * true = free, false = taken, null = unknown (no client, RPC error such
 * as the function not existing yet before the schema reset, or an
 * unexpected reply). Unknown is not taken; the server still enforces
 * uniqueness at sign-up.
 */
export async function supervisorUsernameAvailable(username: string, requireDigit = true): Promise<boolean | null> {
  const client = getSupabase();
  if (!client) return null;
  try {
    const { data, error } = await client.rpc('supervisor_username_available', {
      p_username: username.trim().toLowerCase(),
      p_require_digit: requireDigit,
    });
    if (error) return null;
    if (data === true) return true;
    if (data === false) return false;
    return null;
  } catch {
    return null;
  }
}

/**
 * Self-registration from /supervisor with a username: the signed-in
 * synthetic account asks for supervisor access. The database derives the
 * username from the account address and creates only its own pending row
 * plus a 6-digit activation code the owner reads in Settings.
 */
export async function requestUserAccess(accountType: 'user' | 'supervisor' = 'user'): Promise<{
  ok: boolean;
  status: SupervisorRequestStatus | null;
  message: string;
}> {
  const client = getSupabase();
  if (!client) return { ok: false, status: null, message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  try {
    let { data, error } = await client.rpc('request_user_access', { p_account_type: accountType });
    if (error && accountType === 'supervisor' && /request_user_access|schema cache|does not exist/i.test(error.message || '')) {
      // Before the username-accounts migration, supervisor requests still
      // go through the original RPC.
      ({ data, error } = await client.rpc('request_supervisor_access'));
    }
    if (error) {
      logUserError('access.request-supervisor', error);
      const setup = supervisorSetupErrorMessage(`${error.code || ''} ${error.message || ''}`);
      return { ok: false, status: null, message: setup || arabicUserError(error, 'تعذر إنشاء الحساب. حاول تاني.') };
    }
    const status = data === 'pending' || data === 'approved' || data === 'rejected' ? data : null;
    return { ok: status !== null, status, message: status ? '' : 'تعذر إنشاء الحساب. حاول تاني.' };
  } catch (err: any) {
    logUserError('access.request-supervisor', err);
    const setup = supervisorSetupErrorMessage(err?.message || '');
    return { ok: false, status: null, message: setup || arabicUserError(err, 'تعذر إنشاء الحساب. حاول تاني.') };
  }
}

export type ActivationCodeResult = 'approved' | 'wrong' | 'expired' | 'locked' | 'not-pending' | 'error';

/** The supervisor enters the 6-digit code the owner gave him. */
export async function verifySupervisorActivationCode(code: string): Promise<{
  result: ActivationCodeResult;
  message: string;
}> {
  const client = getSupabase();
  if (!client) return { result: 'error', message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  try {
    const { data, error } = await client.rpc('verify_supervisor_activation_code', {
      p_code: code.trim(),
    });
    if (error) {
      logUserError('access.verify-activation', error);
      return { result: 'error', message: arabicUserError(error, 'تعذر تفعيل الحساب. حاول تاني.') };
    }
    switch (data) {
      case 'approved':
        return { result: 'approved', message: '' };
      case 'wrong':
        return { result: 'wrong', message: 'الكود غير صحيح.' };
      case 'expired':
        return { result: 'expired', message: 'الكود انتهت صلاحيته. جدّد الكود.' };
      case 'locked':
        return { result: 'locked', message: 'الكود اتلغى. جدّد الكود.' };
      default:
        return { result: 'not-pending', message: 'الحساب ده مش بانتظار التفعيل.' };
    }
  } catch (err: any) {
    logUserError('access.verify-activation', err);
    return { result: 'error', message: arabicUserError(err, 'تعذر تفعيل الحساب. حاول تاني.') };
  }
}

/** Renew the 6-digit code (own pending account, or the owner for a request). */
export async function renewSupervisorActivationCode(email?: string): Promise<{
  ok: boolean;
  message: string;
}> {
  const client = getSupabase();
  if (!client) return { ok: false, message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  try {
    const { data, error } = await client.rpc('renew_supervisor_activation_code', {
      p_email: email ? normalizeEmail(email) : null,
    });
    if (error) {
      logUserError('access.renew-activation', error);
      return { ok: false, message: arabicUserError(error, 'تعذر تجديد الكود. حاول تاني.') };
    }
    if (data === 'renewed') return { ok: true, message: 'تم تجديد الكود.' };
    if (data === 'cooldown') return { ok: false, message: 'استنى شوية وجدّد الكود تاني.' };
    return { ok: false, message: 'الحساب ده مش بانتظار التفعيل.' };
  } catch (err: any) {
    logUserError('access.renew-activation', err);
    return { ok: false, message: arabicUserError(err, 'تعذر تجديد الكود. حاول تاني.') };
  }
}

export interface PendingSupervisorCode {
  email: string;
  username: string;
  code: string | null;
  expiresAt: string | null;
  attempts: number;
  createdAt: string | null;
  accountType: 'user' | 'supervisor';
  sections: string[];
}

/** Owner-only: pending supervisor requests with their live codes. */
export async function listPendingSupervisorCodes(): Promise<{
  ok: boolean;
  rows: PendingSupervisorCode[];
  message: string;
}> {
  const client = getSupabase();
  if (!client) return { ok: false, rows: [], message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  try {
    const { data, error } = await client.rpc('owner_supervisor_activation_codes');
    if (error) {
      logUserError('access.pending-codes', error);
      return { ok: false, rows: [], message: arabicUserError(error, 'تعذر تحميل طلبات المشرفين. حاول تاني.') };
    }
    const rows = (Array.isArray(data) ? data : []).map((row: any) => ({
      email: String(row?.email || ''),
      username: String(row?.username || ''),
      code: row?.code ? String(row.code) : null,
      expiresAt: row?.expires_at ? String(row.expires_at) : null,
      attempts: Number(row?.attempts || 0),
      createdAt: row?.created_at ? String(row.created_at) : null,
      accountType: row?.account_type === 'supervisor' ? ('supervisor' as const) : ('user' as const),
      sections: Array.isArray(row?.sections) ? row.sections.map(String) : [],
    }));
    return { ok: true, rows, message: '' };
  } catch (err: any) {
    logUserError('access.pending-codes', err);
    return { ok: false, rows: [], message: arabicUserError(err, 'تعذر تحميل طلبات المشرفين. حاول تاني.') };
  }
}

/** Owner-only rejection of a pending supervisor request (Settings). */
export async function rejectSupervisorRequest(email: string): Promise<{ ok: boolean; message: string }> {
  const client = getSupabase();
  if (!client) return { ok: false, message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  try {
    const { error } = await client.rpc('reject_supervisor_request', {
      p_email: normalizeEmail(email),
    });
    if (error) {
      logUserError('access.reject-supervisor', error);
      return { ok: false, message: arabicUserError(error, 'تعذر تنفيذ الرفض. حاول تاني.') };
    }
    return { ok: true, message: 'تم الرفض.' };
  } catch (err: any) {
    logUserError('access.reject-supervisor', err);
    return { ok: false, message: arabicUserError(err, 'تعذر تنفيذ الرفض. حاول تاني.') };
  }
}

/**
 * Sends the Supabase invitation email. The invitation itself has to be created
 * with the project's secret key, which must never live in the browser, so it is
 * done by a small server function (supabase/functions/invite-user). When that
 * function is not deployed yet the row is still saved and the screen says so.
 */
export async function inviteAppUser(email: string): Promise<{ ok: boolean; message: string }> {
  const client = getSupabase();
  if (!client) return { ok: false, message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  try {
    const { data, error } = await client.functions.invoke('invite-user', {
      body: { email: normalizeEmail(email), redirectTo: window.location.origin },
    });
    if (error) {
      return {
        ok: false,
        message: 'الإيميل اتسجل، لكن لينك الدعوة محتاج تفعيل مرة واحدة من لوحة Supabase.',
      };
    }
    const message = (data as any)?.message;
    // Only a short Arabic sentence from our own function is shown as-is.
    return {
      ok: true,
      message:
        typeof message === 'string' && message.length <= 160 && /[\u0600-\u06FF]/.test(message)
          ? message
          : 'تم إرسال الدعوة.',
    };
  } catch {
    return {
      ok: false,
      message: 'الإيميل اتسجل، لكن لينك الدعوة محتاج تفعيل مرة واحدة من لوحة Supabase.',
    };
  }
}

export async function requestSupervisorAccess() {
  return requestUserAccess('supervisor');
}

/** Owner assigns screens to a pending account before activation. */
export async function ownerSetPendingSections(email: string, sections: string[]): Promise<{ ok: boolean; message: string }> {
  const client = getSupabase();
  if (!client) return { ok: false, message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  try {
    const { error } = await client.rpc('owner_set_pending_sections', {
      p_email: normalizeEmail(email),
      p_sections: sections,
    });
    if (error) return { ok: false, message: arabicUserError(error, 'تعذر حفظ الصلاحيات. حاول تاني.') };
    return { ok: true, message: 'تم الحفظ.' };
  } catch (err: any) {
    return { ok: false, message: arabicUserError(err, 'تعذر حفظ الصلاحيات. حاول تاني.') };
  }
}

/** Owner gives an existing email account a username for main-site sign-in. */
export async function ownerSetUsername(email: string, username: string): Promise<{ ok: boolean; message: string }> {
  const client = getSupabase();
  if (!client) return { ok: false, message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  try {
    const { error } = await client.rpc('owner_set_username', {
      p_email: normalizeEmail(email),
      p_username: username.trim().toLowerCase(),
    });
    if (error) {
      if (/موجود بالفعل/.test(error.message || '')) return { ok: false, message: 'الاسم ده موجود بالفعل.' };
      return { ok: false, message: arabicUserError(error, 'تعذر حفظ اسم المستخدم. حاول تاني.') };
    }
    return { ok: true, message: 'تم الحفظ.' };
  } catch (err: any) {
    return { ok: false, message: arabicUserError(err, 'تعذر حفظ اسم المستخدم. حاول تاني.') };
  }
}

/** Username -> sign-in address (synthetic, or the real address of an alias account). */
export async function resolveUsernameLogin(username: string): Promise<string> {
  const clean = username.trim().toLowerCase();
  const fallback = `${clean}@supervisor.marseilletravel.local`;
  const client = getSupabase();
  if (!client) return fallback;
  try {
    const { data, error } = await client.rpc('resolve_username_login', { p_username: clean });
    if (error || typeof data !== 'string' || !data.includes('@')) return fallback;
    return data;
  } catch {
    return fallback;
  }
}

/** Owner marks/unmarks an account as manager (مدير): reports, read-only. */
export async function ownerSetManager(email: string, isManager: boolean): Promise<{ ok: boolean; message: string }> {
  const client = getSupabase();
  if (!client) return { ok: false, message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
  const target = normalizeEmail(email);
  if (isOwnerEmail(target)) return { ok: false, message: 'صاحب المنظومة مش بيتعدل من هنا.' };
  try {
    const { error } = await client.from('app_users')
      .update(isManager ? { role: 'manager', sections: [] } : { role: 'staff' })
      .eq('email', target);
    if (error) {
      logUserError('access.manager', error);
      return { ok: false, message: arabicUserError(error, 'تعذر الحفظ. حاول تاني.') };
    }
    return { ok: true, message: 'تم الحفظ.' };
  } catch (err: any) {
    logUserError('access.manager', err);
    return { ok: false, message: arabicUserError(err, 'تعذر الحفظ. حاول تاني.') };
  }
}
