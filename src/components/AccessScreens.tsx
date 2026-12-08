import { useState, type FormEvent } from 'react';
import { ShieldAlert, LogOut, KeyRound, Eye, EyeOff } from 'lucide-react';
import { marsiliaLogo } from '../assets/images';

/** Shown for the second it takes to read the session from the device. */
export function FullScreenLoading() {
  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center gap-3 bg-slate-50" dir="rtl">
      <img src={marsiliaLogo} alt="مارسيليا تراڤيل" className="w-16 h-16 rounded-full object-cover shadow-sm" />
      <div className="flex items-center gap-2 text-sm font-bold text-slate-500">
        <span className="w-4 h-4 rounded-full border-2 border-slate-300 border-t-slate-700 animate-spin" />
        <span>جاري التحقق من الحساب…</span>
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
    <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 p-6" dir="rtl">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-7 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center">
          <ShieldAlert className="w-7 h-7 text-amber-600" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">الحساب مش مفتوح على المنظومة</h1>
        <p className="text-sm text-slate-600 leading-relaxed">{message}</p>
        {email && (
          <p className="text-xs text-slate-400 font-mono" dir="ltr">
            {email}
          </p>
        )}
        <button
          onClick={onSignOut}
          className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2"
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
    <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 p-6" dir="rtl">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-7 space-y-4"
      >
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center">
            <KeyRound className="w-6 h-6 text-slate-700" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">حدد كلمة المرور بتاعتك</h1>
          {email && (
            <p className="text-xs text-slate-500 font-mono" dir="ltr">
              {email}
            </p>
          )}
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-xs font-medium text-center">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">كلمة المرور الجديدة</label>
          <div className="relative">
            <input
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              dir="ltr"
              className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 focus:border-[#ea8c16] focus:bg-white focus:ring-4 focus:ring-[#ea8c16]/10 rounded-xl text-slate-800 text-sm font-medium transition outline-none"
            />
            <button
              type="button"
              onClick={() => setShow(!show)}
              className="absolute inset-y-0 left-0 pl-3.5 pr-2 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
            >
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">تأكيد كلمة المرور</label>
          <input
            type={show ? 'text' : 'password'}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            dir="ltr"
            className="w-full px-4 py-3 bg-slate-50 border border-slate-200 focus:border-[#ea8c16] focus:bg-white focus:ring-4 focus:ring-[#ea8c16]/10 rounded-xl text-slate-800 text-sm font-medium transition outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 px-6 bg-[#ea8c16] hover:bg-[#d4740e] text-white font-bold text-sm rounded-xl transition shadow-lg shadow-amber-600/25 disabled:opacity-60 cursor-pointer"
        >
          {saving ? 'جاري الحفظ…' : 'حفظ كلمة المرور والدخول'}
        </button>

        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            className="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-800 transition cursor-pointer"
          >
            الدخول من غير تغيير
          </button>
        )}
      </form>
    </div>
  );
}
