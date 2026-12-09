import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, AlertCircle, Info, X } from 'lucide-react';
import { TOAST_EVENT, type ToastPayload } from '../services/notify';

/**
 * The one place a message appears, wherever the person is in the app.
 *
 * Calm on purpose: white surface, one line, no colour band. A success leaves on
 * its own; a failure stays longer and can be closed.
 */

interface Item extends ToastPayload {
  id: number;
}

const ICONS = {
  success: Check,
  error: AlertCircle,
  info: Info,
};

export default function ToastHost() {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);
  const timers = useRef<Map<number, number>>(new Map());

  const drop = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastPayload>).detail;
      if (!detail || !detail.text) return;
      seq.current += 1;
      const id = seq.current;
      setItems((prev) => [...prev.slice(-2), { id, text: detail.text, kind: detail.kind, action: detail.action }]);
      const life = detail.action ? 12000 : detail.kind === 'error' ? 8000 : 4000;
      timers.current.set(id, window.setTimeout(() => drop(id), life));
    };

    window.addEventListener(TOAST_EVENT, onToast);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
    };
  }, [drop]);

  if (items.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 inset-x-0 z-[60] flex flex-col items-center gap-2 px-3 pointer-events-none no-print"
      role="status"
      aria-live="polite"
    >
      {items.map((item) => {
        const Icon = ICONS[item.kind] || Info;
        return (
          <div
            key={item.id}
            className="pointer-events-auto w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-sm px-3.5 py-2.5 flex items-start gap-2.5 text-right"
            dir="rtl"
          >
            <Icon
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                item.kind === 'error' ? 'text-rose-600' : 'text-slate-500'
              }`}
            />
            <span className="flex-1 text-xs text-slate-800 leading-relaxed">{item.text}</span>
            {item.action && (
              <button
                type="button"
                onClick={() => {
                  try {
                    item.action!.run();
                  } finally {
                    drop(item.id);
                  }
                }}
                className="shrink-0 px-2 py-0.5 -my-0.5 rounded-lg text-xs font-semibold text-slate-900 hover:bg-slate-100 transition cursor-pointer"
              >
                {item.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => drop(item.id)}
              className="p-1 -m-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
