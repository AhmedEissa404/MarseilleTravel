/**
 * Supervisor usernames. Supervisors sign in with a username, not an email:
 * behind the scenes the username maps to a synthetic internal address that
 * Supabase Auth accepts, so no email is ever sent to a supervisor. The
 * database re-checks every rule here (request_supervisor_access derives the
 * username from the signed-in synthetic address, never from client input).
 */

export const SUPERVISOR_USERNAME_DOMAIN = 'supervisor.marseilletravel.local';

export function normalizeSupervisorUsername(value: string): string {
  return (value || '').trim().toLowerCase();
}

export function supervisorUsernameToEmail(username: string): string {
  return `${normalizeSupervisorUsername(username)}@${SUPERVISOR_USERNAME_DOMAIN}`;
}

export function isSupervisorUsernameEmail(email: string | null | undefined): boolean {
  return (email || '').trim().toLowerCase().endsWith(`@${SUPERVISOR_USERNAME_DOMAIN}`);
}

export function supervisorUsernameFromEmail(email: string | null | undefined): string {
  const clean = (email || '').trim().toLowerCase();
  return isSupervisorUsernameEmail(clean) ? clean.slice(0, -(`@${SUPERVISOR_USERNAME_DOMAIN}`.length)) : '';
}

/** Login accepts a supervisor username or a real email (owner/admin). */
export function supervisorLoginEmail(identifier: string): string {
  const clean = (identifier || '').trim().toLowerCase();
  return clean.includes('@') ? clean : supervisorUsernameToEmail(clean);
}

export type SupervisorUsernameCheck =
  | { ok: true; username: string }
  | { ok: false; message: string };

/**
 * Letters and numbers only, 4–30 characters, at least one letter. Main
 * accounts must also contain a digit (the default); supervisors may use
 * a plain name with no digit (Ahmed, 2026-12-28) — uniqueness is still
 * enforced by the availability check and the database. There is no
 * explanatory hint text in the form itself.
 */
export function validateSupervisorUsername(
  value: string,
  options: { requireDigit?: boolean } = {},
): SupervisorUsernameCheck {
  const username = normalizeSupervisorUsername(value);
  if (!username) return { ok: false, message: 'اكتب اسم المستخدم.' };
  if (!/^[a-z0-9]+$/.test(username)) {
    return { ok: false, message: 'اسم المستخدم حروف وأرقام بس.' };
  }
  if (options.requireDigit !== false && !/[0-9]/.test(username)) {
    return { ok: false, message: 'لازم تضيف أرقام لاسم المستخدم.' };
  }
  if (!/[a-z]/.test(username)) {
    return { ok: false, message: 'لازم تضيف حروف لاسم المستخدم.' };
  }
  if (username.length < 4 || username.length > 30) {
    return { ok: false, message: 'اسم المستخدم من 4 لـ 30 حرف ورقم.' };
  }
  return { ok: true, username };
}

/**
 * Availability is tri-state: true = free, false = taken, null = unknown
 * (the check itself failed, e.g. the RPC does not exist yet before the
 * schema reset). Unknown must never be shown as taken.
 */
export type SupervisorUsernameAvailability = boolean | null;

export function supervisorUsernameAvailabilityState(
  available: SupervisorUsernameAvailability,
): 'available' | 'taken' | 'unknown' {
  if (available === true) return 'available';
  if (available === false) return 'taken';
  return 'unknown';
}

/** Seconds left on an activation code; 0 once it has expired. */
export function activationCodeSecondsLeft(expiresAt: string | null | undefined, nowMs: number): number {
  if (!expiresAt) return 0;
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(expiry)) return 0;
  return Math.max(0, Math.ceil((expiry - nowMs) / 1000));
}

export function formatCountdown(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Arabic message for a supervisor Auth failure. */
export function supervisorAuthErrorMessage(raw: string): string {
  const message = (raw || '').toLowerCase();
  if (message.includes('email not confirmed') || message.includes('email_not_confirmed')) {
    return 'الحساب لسه مش مفعّل. اقفل Confirm email في Supabase وحاول تاني.';
  }
  if (message.includes('invalid login credentials')) return 'اسم المستخدم أو كلمة المرور غير صحيحة.';
  if (message.includes('already registered') || message.includes('already exists')) return 'الاسم ده موجود بالفعل.';
  if (message.includes('password') && (message.includes('least') || message.includes('weak') || message.includes('short'))) return 'كلمة المرور قصيرة أو ضعيفة.';
  if (message.includes('signups not allowed') || message.includes('signup is disabled')) return 'إنشاء الحسابات مقفول حاليًا. تواصل مع صاحب المنظومة.';
  if (message.includes('rate limit') || message.includes('too many')) return 'محاولات كتير في وقت قصير. استنى دقيقة وحاول تاني.';
  if (message.includes('failed to fetch') || message.includes('network')) return 'مفيش اتصال بالنت. اتأكد من الشبكة وحاول تاني.';
  return 'تعذر تسجيل الدخول. اتأكد من اسم المستخدم وكلمة المرور وحاول تاني.';
}

/**
 * The pending-request RPC only exists after the full schema has run.
 * Before that, PostgREST/Postgres report a missing function; surface a
 * short setup message instead of a generic login failure.
 */
export function supervisorSetupErrorMessage(raw: string): string | null {
  const message = (raw || '').toLowerCase();
  if (
    message.includes('request_supervisor_access') ||
    message.includes('could not find the function') ||
    message.includes('function public.') && message.includes('does not exist') ||
    message.includes('schema cache')
  ) {
    return 'إعداد قاعدة البيانات لسه مخلصش. شغّل ملف السكيما الأول وحاول تاني.';
  }
  return null;
}
