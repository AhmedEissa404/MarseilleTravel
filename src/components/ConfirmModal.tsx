import { useEffect, useRef } from 'react';

interface ConfirmModalProps {
  isOpen: boolean;
  title?: string;
  /** One short line of body text. */
  message?: string;
  /** The thing being acted on, in regular weight. */
  object?: string;
  confirmText?: string;
  cancelText?: string;
  isDeleting?: boolean;
  /** Restrained red text button for destructive actions (default true). */
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * The one confirmation dialog. Neutral surface, a plain title, one short line,
 * the object in regular weight. Cancel is the quiet default (focused, so Enter
 * does not delete by accident); Escape cancels. Same on desktop and mobile.
 */
export default function ConfirmModal({
  isOpen,
  title = 'حذف',
  message,
  object,
  confirmText = 'حذف',
  cancelText = 'إلغاء',
  isDeleting = false,
  destructive = true,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 select-none"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div
        className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-sm border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-medium text-slate-900">{title}</h3>
        {(message || object) && (
          <p className="mt-2 text-sm text-slate-600 leading-relaxed font-normal">
            {message}
            {message && object ? ' ' : ''}
            {object && <span className="font-normal text-slate-800">{object}</span>}
          </p>
        )}
        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            className="px-4 py-2 text-sm font-normal text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            className={`px-4 py-2 text-sm font-normal rounded-xl transition cursor-pointer disabled:opacity-50 hover:bg-slate-100 ${
              destructive ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {isDeleting ? 'جاري الحذف...' : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
