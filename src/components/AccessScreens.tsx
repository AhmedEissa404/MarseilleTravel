import { useState, type FormEvent } from 'react';
import { ShieldAlert, LogOut, KeyRound, Eye, EyeOff, DatabaseZap } from 'lucide-react';
import { marsiliaLogo } from '../assets/images';

/** Shown for the second it takes to read the session from the device. */
export function FullScreenLoading() {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center gap-3.5 bg-canvas" dir="rtl" role="status" aria-label="مارسيليا ترافيل">
      <img src={marsiliaLogo} alt="" className="w-24 h-24 rounded-full object-cover shadow-card" />
      <div className="text-xl font-extrabold text-brand-900">مارسيليا ترافيل</div>
      <div className="h-[3px] w-[140px] overflow-hidden rounded-full bg-line">
        <div className="app-loading-bar h-full w-2/5 rounded-full bg-brand-800" />
      </div>
    </div>
  );
}

/** A signed-in account that has no access, or has been stopped. */
export function AccessRefused({
  message,
  email,
  onSignOut,
}: {
  message: string;
  email: string | null;
  onSignOut: () => void;
}) {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-canvas p-6" dir="rtl">
      <div className="w-full max-w-md bg-surface border border-line rounded-xl shadow-sm p-7 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-full bg-warning-50 border border-warning-700/20 flex items-center justify-center">
          <ShieldAlert className="w-7 h-7 text-ink-soft" />
        </div>
        <h1 className="text-lg font-bold text-ink">الحساب مش مفتوح على المنظومة</h1>
        <p className="text-sm text-muted leading-relaxed">{message}</p>
        {email && (
          <p className="text-xs text-faint font-mono" dir="ltr">
            {email}
          </p>
        )}
        <button
          onClick={onSignOut}
          className="w-full py-2.5 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );
}

/** Shown once, right after an invitation or a reset link is opened. */
export function SetPasswordScreen({
  email,
  onSubmit,
  onSkip,
}: {
  email: string | null;
  onSubmit: (password: string) => Promise<{ ok: boolean; message: string }>;
  onSkip?: () => void;
}) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('كلمة المرور لازم 8 حروف أو أرقام على الأقل.');
      return;
    }
    if (password !== confirm) {
      setError('الكلمتين مش زي بعض.');
      return;
    }
    setSaving(true);
    const result = await onSubmit(password);
    if (!result.ok) {
      setError(result.message);
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-canvas p-6" dir="rtl">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-surface border border-line rounded-xl shadow-sm p-7 space-y-4"
      >
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-full bg-canvas border border-line flex items-center justify-center">
            <KeyRound className="w-6 h-6 text-ink-soft" />
          </div>
          <h1 className="text-lg font-bold text-ink">حدد كلمة المرور بتاعتك</h1>
          {email && (
            <p className="text-xs text-muted font-mono" dir="ltr">
              {email}
            </p>
          )}
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-danger-50 border border-danger-700/20 text-danger-700 text-xs font-medium text-center">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="set-password-new" className="block text-[13px] font-semibold text-ink-soft mb-1.5">كلمة المرور الجديدة</label>
          <div className="relative">
            <input
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              id="set-password-new"
              required
              dir="ltr"
              className="w-full pl-11 pr-4 py-3 bg-canvas border border-line focus:border-line focus:bg-surface focus:ring-4 focus:ring-slate-200/10 rounded-xl text-slate-800 text-sm font-medium transition outline-none"
            />
            <button
              type="button"
              onClick={() => setShow(!show)}
              className="absolute inset-y-0 left-0 pl-3.5 pr-2 flex items-center text-faint hover:text-muted cursor-pointer"
              aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
            >
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="set-password-confirm" className="block text-[13px] font-semibold text-ink-soft mb-1.5">تأكيد كلمة المرور</label>
          <input
            type={show ? 'text' : 'password'}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            id="set-password-confirm"
            required
            dir="ltr"
            className="w-full px-4 py-3 bg-canvas border border-line focus:border-line focus:bg-surface focus:ring-4 focus:ring-slate-200/10 rounded-xl text-slate-800 text-sm font-medium transition outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 px-6 bg-brand-700 hover:bg-brand-800 text-white font-bold text-sm rounded-xl transition shadow-sm  disabled:opacity-60 cursor-pointer"
        >
          {saving ? 'جاري الحفظ…' : 'حفظ كلمة المرور والدخول'}
        </button>

        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            className="w-full text-center text-xs font-bold text-muted hover:text-slate-800 transition cursor-pointer"
          >
            الدخول من غير تغيير
          </button>
        )}
      </form>
    </div>
  );
}

/**
 * Production build with no valid Supabase connection. Closed on purpose:
 * the alternative used to be a silent local-admin mode over device data.
 */
export function ConfigErrorScreen() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-canvas p-6" dir="rtl">
      <div className="w-full max-w-md bg-surface border border-line rounded-xl shadow-sm p-7 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-full bg-warning-50 border border-warning-700/20 flex items-center justify-center">
          <DatabaseZap className="w-7 h-7 text-ink-soft" />
        </div>
        <h1 className="text-lg font-bold text-ink">المنظومة غير مربوطة بقاعدة البيانات</h1>
        <p className="text-sm text-muted leading-relaxed">
          إعدادات الاتصال بـ Supabase ناقصة أو غير صحيحة على هذا النشر، فالمنظومة مقفولة
          حمايةً للبيانات بدل ما تفتح على بيانات الجهاز من غير تسجيل دخول.
        </p>
        <p className="text-xs text-muted leading-relaxed">
          مسؤول المنظومة: اتأكد إن متغيرات VITE_SUPABASE_URL وVITE_SUPABASE_ANON_KEY مضبوطة
          على الاستضافة بمفتاح anon/publishable العام ورابط https، وبعدين أعد النشر أو حدّث الصفحة.
        </p>
        <button
          onClick={() => window.location.reload()}
          className="w-full py-2.5 px-4 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-sm font-bold transition cursor-pointer"
        >
          تحديث الصفحة
        </button>
      </div>
    </div>
  );
}
