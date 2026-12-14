import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { priceDraftCommit } from '../utils/priceDraft';

interface PriceDraftInputProps {
  value: number;
  onCommit: (value: number) => void;
  className?: string;
  wrapperClassName?: string;
  step?: string;
  min?: string;
  placeholder?: string;
  ariaLabel?: string;
  title?: string;
}

/**
 * A price field that only holds text while it is being edited.
 *
 * Previously every keystroke in the oil/fuel price boxes called the save path,
 * which wrote localStorage, synced the fuel-station row to Supabase and fired
 * app-wide change events; the controlled numeric value was also reformatted
 * under the caret. Typing therefore felt stuck until the sync settled.
 *
 * Here typing touches only this component's draft. The price is committed
 * once, on blur or Enter. Empty or half-typed text ("", "18.") never reaches
 * the save path: an invalid draft simply reverts to the saved price, and
 * Escape cancels the edit.
 */
export default function PriceDraftInput({
  value,
  onCommit,
  className,
  wrapperClassName,
  step,
  min = '0',
  placeholder,
  ariaLabel,
  title,
}: PriceDraftInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelled = useRef(false);

  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    },
    []
  );

  const commitDraft = () => {
    if (cancelled.current) { cancelled.current = false; setDraft(null); return; }
    if (draft === null) return;
    const next = priceDraftCommit(draft, value);
    setDraft(null);
    if (next === null) return;
    onCommit(next);
    setJustSaved(true);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setJustSaved(false), 1600);
  };

  return (
    <span className={`relative inline-flex items-center ${wrapperClassName || ''}`}>
      <input
        type="text"
        inputMode="decimal"
        dir="ltr"
        min={min}
        step={step}
        placeholder={placeholder}
        aria-label={ariaLabel}
        title={title || 'اكتب السعر ثم اضغط Enter أو اخرج من الخانة للحفظ'}
        value={draft ?? (value ? String(value) : '')}
        onFocus={(event) => {
          setDraft(value ? String(value) : '');
          event.currentTarget.select();
        }}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commitDraft}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === 'Escape') {
            cancelled.current = true;
            setDraft(null);
            event.currentTarget.blur();
          }
        }}
        className={className}
      />
      {justSaved && (
        <span
          aria-live="polite"
          className="pointer-events-none absolute -top-2 left-0 z-10 inline-flex items-center gap-0.5 rounded-full bg-emerald-600 px-1.5 py-px text-[9px] font-bold text-white shadow-card"
        >
          <Check className="h-2.5 w-2.5" />
          اتحفظ
        </span>
      )}
    </span>
  );
}
