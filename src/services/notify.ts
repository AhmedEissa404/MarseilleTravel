/**
 * One place for the app to say what just happened.
 *
 * Every screen used to keep its own message (or say nothing at all when a save
 * failed). This is a single bus: a service or a screen calls notifySuccess /
 * notifyError / notifyInfo and the one <ToastHost /> mounted in App shows it,
 * whatever screen the person is on.
 *
 * Deliberately framework-free: it works from a service function as well as from
 * a component, because most of the failures happen inside the data layer.
 */

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastPayload {
  text: string;
  kind: ToastKind;
  /** When present, the toast shows a quiet «تراجع» button that runs this. */
  action?: { label: string; run: () => void };
}

export const TOAST_EVENT = 'marsilia-toast';

let counter = 0;

function emit(text: string, kind: ToastKind): void {
  if (typeof window === 'undefined') return;
  const clean = (text || '').trim();
  if (!clean) return;
  const payload: ToastPayload = { text: clean, kind };
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: payload }));
  counter += 1;
}

export function notifySuccess(text: string): void {
  emit(text, 'success');
}

export function notifyError(text: string): void {
  emit(text, 'error');
}

export function notifyInfo(text: string): void {
  emit(text, 'info');
}

/** A toast that carries one action, used for undoing a delete. */
export function notifyUndo(text: string, onUndo: () => void, label = 'تراجع'): void {
  if (typeof window === 'undefined') return;
  const clean = (text || '').trim();
  if (!clean) return;
  const payload: ToastPayload = { text: clean, kind: 'info', action: { label, run: onUndo } };
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: payload }));
  counter += 1;
}

export function nextToastId(): string {
  counter += 1;
  return `toast-${counter}-${Date.now()}`;
}

/**
 * One plain Arabic sentence for a failure the user has to act on.
 *
 * Raw provider/database messages name tables, constraints and internals the
 * user cannot use, so they stay in the console (logUserError) and the screen
 * gets an action-oriented Arabic sentence instead. A short Arabic message
 * the app itself wrote is passed through unchanged, unless it carries
 * anything that looks like a link, key or token.
 */
export function arabicUserError(err: unknown, fallback = 'حصلت مشكلة. حاول تاني.'): string {
  const record = err && typeof err === 'object' ? (err as Record<string, unknown>) : null;
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : typeof record?.message === 'string'
          ? (record.message as string)
          : '';
  const code = typeof record?.code === 'string' ? (record.code as string) : '';
  const message = `${code} ${raw}`.toLowerCase();

  if (/row-level security|permission denied|violates row-level|42501|not authorized|unauthorized|forbidden/.test(message)) {
    return 'الحساب اللي داخل مش مسموح له يعمل كده. كلّم صاحب المنظومة.';
  }
  if (/invalid login credentials|invalid email or password/.test(message)) {
    return 'الإيميل أو كلمة المرور غير صحيحة.';
  }
  if (/email not confirmed|not confirmed/.test(message)) {
    return 'الحساب لسه مش متفعّل. افتح لينك الدعوة اللي وصلك على الإيميل.';
  }
  if (/already registered|already exists|user already|email_exists/.test(message)) {
    return 'الإيميل ده متسجل قبل كده بالفعل.';
  }
  if (/weak password|password.*(short|least|characters)|password_too_short/.test(message)) {
    return 'كلمة المرور ضعيفة. اكتب 8 حروف أو أرقام على الأقل.';
  }
  if (/invalid email|unable to validate email|email_address_invalid/.test(message)) {
    return 'اكتب إيميل صحيح.';
  }
  if (/rate limit|too many|over_email_send_rate_limit|429/.test(message)) {
    return 'محاولات كتير في وقت قصير. استنى دقيقة وحاول تاني.';
  }
  if (/57014|statement timeout|canceling statement/.test(message)) {
    return 'قاعدة البيانات أخدت وقت طويل في العملية دي. حاول تاني.';
  }
  if (/failed to fetch|network|timeout|timed out|fetch failed|load failed|offline/.test(message)) {
    return 'مفيش اتصال بالسحابة دلوقتي. اتأكد من النت وحاول تاني.';
  }
  if (/duplicate key|23505|unique constraint/.test(message)) {
    return 'الحاجة دي متسجلة قبل كده بالفعل.';
  }
  if (/foreign key|23503/.test(message)) {
    return 'في حاجة مرتبطة بالسجل ده، فمش هينفع يكمل كده. راجع البيانات المرتبطة الأول.';
  }
  if (/check constraint|23514|invalid input|22p02|not-null|23502/.test(message)) {
    return 'في قيمة مش مقبولة في البيانات. راجع اللي كتبته وحاول تاني.';
  }
  if (/does not exist|relation|pgrst204|pgrst205|schema cache|42p01|42703/.test(message)) {
    return 'قاعدة البيانات محتاجة ملف إعداد ناقص. كلّم صاحب المنظومة.';
  }
  if (/jwt|session|refresh token|auth.*expired|invalid token/.test(message)) {
    return 'الجلسة خلصت. سجّل الدخول تاني.';
  }
  if (
    raw &&
    raw.length <= 160 &&
    /[\u0600-\u06FF]/.test(raw) &&
    !/https?:\/\/|eyj[a-z0-9_-]{10,}|sb_(secret|publishable)_|service_role|apikey|authorization/i.test(raw)
  ) {
    return raw;
  }
  return fallback;
}

/** Kept name for the save flows; same mapping, save-flavoured fallback. */
export function arabicSaveError(err: unknown, fallback = 'تعذر الحفظ'): string {
  const mapped = arabicUserError(err, fallback);
  if (mapped === 'مفيش اتصال بالسحابة دلوقتي. اتأكد من النت وحاول تاني.') {
    return 'مفيش اتصال بالسحابة دلوقتي. اللي عملته محفوظ على الجهاز وهيتعاد لوحده.';
  }
  return mapped;
}

/** Details for the console only; never the screen, never a secret value. */
export function logUserError(scope: string, err: unknown): void {
  const record = err && typeof err === 'object' ? (err as Record<string, unknown>) : null;
  const message =
    err instanceof Error
      ? err.message
      : typeof record?.message === 'string'
        ? (record.message as string)
        : 'unknown error';
  const code = typeof record?.code === 'string' ? ` (${record.code as string})` : '';
  console.error(`[${scope}]${code} ${String(message).slice(0, 300)}`);
}
