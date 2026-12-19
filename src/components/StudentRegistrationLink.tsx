import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export default function StudentRegistrationLink() {
  const link = `${window.location.origin}/register`;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div>
      <label htmlFor="student-registration-link" className="block text-xs font-bold text-slate-700 mb-1">
        لينك تسجيل الطلاب
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id="student-registration-link"
          type="url"
          dir="ltr"
          readOnly
          value={link}
          onFocus={(e) => e.target.select()}
          className="min-w-0 flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl outline-hidden font-bold"
        />
        <button
          type="button"
          onClick={() => void copy()}
          className="min-h-10 rounded-xl bg-white border border-line px-4 py-2 text-xs font-bold text-ink transition hover:bg-canvas cursor-pointer inline-flex items-center gap-1.5"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'اتنسخ' : 'نسخ'}
        </button>
      </div>
    </div>
  );
}
