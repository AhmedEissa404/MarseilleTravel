/**
 * Keyboard behaviour shared by every pop-up window in the app, installed once
 * from App so no screen has to remember it:
 *
 *  - Escape closes the top-most window (by pressing its own close / cancel
 *    button, so each screen's own clean-up still runs).
 *  - Enter inside a field saves, for windows that are not a <form> already
 *    (a real <form> submits on Enter by itself).
 *  - When a window opens, the first empty field gets the cursor (skipped on
 *    touch screens, where it would only pop the keyboard up).
 *
 * Nothing here deletes or changes data on its own: Enter only presses the
 * window's existing primary button, and never for a delete confirmation.
 */

const OVERLAY_SELECTOR = 'div.fixed.inset-0:not([role="dialog"])';
const FIELD_SELECTOR =
  'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([disabled]):not([readonly]), select:not([disabled]), textarea:not([disabled])';

function isVisible(el: HTMLElement): boolean {
  return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
}

/** Windows only: the full-screen backdrops that actually hold a dialog box. */
function windowOverlays(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(OVERLAY_SELECTOR)).filter(
    (el) => isVisible(el) && el.querySelector('button, input, select, textarea')
  );
}

function topOverlay(): HTMLElement | null {
  const list = windowOverlays();
  return list.length ? list[list.length - 1] : null;
}

function findCloseButton(overlay: HTMLElement): HTMLButtonElement | null {
  const buttons = Array.from(overlay.querySelectorAll<HTMLButtonElement>('button')).filter(
    (b) => !b.disabled
  );
  const byLabel = buttons.find((b) => {
    const label = (b.getAttribute('aria-label') || b.getAttribute('title') || '').trim();
    return label === 'إغلاق' || label === 'إلغاء' || label === 'close';
  });
  if (byLabel) return byLabel;
  return (
    buttons.find((b) => {
      const text = (b.textContent || '').trim();
      return text === 'إلغاء' || text === 'إغلاق' || text === 'إلغاء الأمر' || text === 'رجوع';
    }) || null
  );
}

function findPrimaryButton(overlay: HTMLElement): HTMLButtonElement | null {
  const buttons = Array.from(overlay.querySelectorAll<HTMLButtonElement>('button')).filter(
    (b) => !b.disabled && isVisible(b)
  );
  const primary = buttons.filter(
    (b) =>
      (/\bbg-slate-900\b/.test(b.className) || b.type === 'submit') &&
      !/حذف|مسح|تصفير|إزالة/.test(b.textContent || '')
  );
  return primary.length ? primary[primary.length - 1] : null;
}

export function installModalKeyboard(): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (e.key !== 'Escape' && e.key !== 'Enter') return;
    const overlay = topOverlay();
    if (!overlay) return;

    if (e.key === 'Escape') {
      const close = findCloseButton(overlay);
      if (close) {
        e.preventDefault();
        close.click();
      }
      return;
    }

    // Enter
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (!target || !overlay.contains(target)) return;
    if (target.tagName !== 'INPUT') return;
    const type = (target as HTMLInputElement).type;
    if (['button', 'submit', 'checkbox', 'radio', 'file'].includes(type)) return;
    if (target.closest('form')) return; // the browser already submits a form on Enter
    const primary = findPrimaryButton(overlay);
    if (primary) {
      e.preventDefault();
      primary.click();
    }
  };

  const seen = new WeakSet<HTMLElement>();
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const observer = new MutationObserver(() => {
    if (coarse) return;
    const overlay = topOverlay();
    if (!overlay || seen.has(overlay)) return;
    seen.add(overlay);
    const active = document.activeElement as HTMLElement | null;
    if (active && overlay.contains(active) && active.matches(FIELD_SELECTOR)) return;
    const fields = Array.from(overlay.querySelectorAll<HTMLElement>(FIELD_SELECTOR)).filter(isVisible);
    const first =
      fields.find((f) => !(f as HTMLInputElement).value && f.tagName !== 'SELECT') || fields[0];
    first?.focus();
  });

  document.addEventListener('keydown', onKeyDown);
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    document.removeEventListener('keydown', onKeyDown);
    observer.disconnect();
  };
}
