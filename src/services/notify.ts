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
 * One plain Arabic sentence for a failed save.
 *
 * The interesting case is the database refusing the write because of the
 * account's permissions: before this existed, that looked exactly like a save
 * that worked, and the row only lived on the device.
 */
export function arabicSaveError(err: unknown, fallback = 'تعذر الحفظ'): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const message = (raw || '').toLowerCase();

  if (
    message.includes('row-level security') ||
    message.includes('permission denied') ||
    message.includes('violates row-level') ||
    message.includes('42501')
  ) {
    return 'الحساب اللي داخل مش مسموح له يحفظ في الحتة دي. كلّم صاحب المنظومة.';
  }
  if (
    message.includes('failed to fetch') ||
    message.includes('network') ||
    message.includes('timeout') ||
    message.includes('fetch failed')
  ) {
    return 'مفيش اتصال بالسحابة دلوقتي. اللي عملته محفوظ على الجهاز وهيتعاد لوحده.';
  }
  if (message.includes('duplicate key') || message.includes('23505')) {
    return 'الحاجة دي متسجلة قبل كده بالفعل.';
  }
  if (message.includes('does not exist') || message.includes('relation')) {
    return 'قاعدة البيانات محتاجة ملف إعداد ناقص. كلّم صاحب المنظومة.';
  }
  if (raw && raw.length <= 120 && /[\u0600-\u06FF]/.test(raw)) {
    return raw;
  }
  return fallback;
}
