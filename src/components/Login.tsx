import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Mail } from 'lucide-react';
import MarsiliaLogo from './MarsiliaLogo';
import { loginHero, marsiliaLogo } from '../assets/images';
import { getSupabase } from '../services/supabase';

/**
 * Real sign-in. The email and password are checked by Supabase, not by anything
 * in this file: what the browser can check, a visitor can read.
 */

function arabicAuthError(rawMessage: string): string {
  const message = (rawMessage || '').toLowerCase();
  if (message.includes('invalid login credentials')) return 'الإيميل أو كلمة المرور غير صحيحة.';
  if (message.includes('email not confirmed')) return 'الحساب لسه مش متفعّل. افتح لينك الدعوة اللي وصلك على الإيميل.';
  if (message.includes('rate limit') || message.includes('too many')) return 'محاولات كتير في وقت قصير. استنى دقيقة وحاول تاني.';
  if (message.includes('failed to fetch') || message.includes('network')) return 'مفيش اتصال بالنت. اتأكد من الشبكة وحاول تاني.';
  if (message.includes('user not found')) return 'الإيميل ده مش متسجل في المنظومة.';
  return rawMessage || 'تعذر تسجيل الدخول.';
}

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const client = getSupabase();
    if (!client) {
      setError('المنظومة مش مربوطة بقاعدة البيانات على الجهاز ده.');
      return;
    }

    setIsLoading(true);
    try {
      const { error: signInError } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signInError) {
        setError(arabicAuthError(signInError.message));
        setIsLoading(false);
        return;
      }
      // The provider picks the session up and swaps this screen for the app.
    } catch (err: any) {
      setError(arabicAuthError(err?.message || ''));
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setError('');
    setNotice('');
    const target = email.trim().toLowerCase();
    if (!target) {
      setError('اكتب إيميلك الأول، وبعدين اضغط «نسيت كلمة المرور».');
      return;
    }
    const client = getSupabase();
    if (!client) {
      setError('المنظومة مش مربوطة بقاعدة البيانات على الجهاز ده.');
      return;
    }
    setIsSendingReset(true);
    try {
      const { error: resetError } = await client.auth.resetPasswordForEmail(target, {
        redirectTo: window.location.origin,
      });
      if (resetError) {
        setError(arabicAuthError(resetError.message));
      } else {
        setNotice('بعتنالك لينك على الإيميل تحدد منه كلمة مرور جديدة.');
      }
    } catch (err: any) {
      setError(arabicAuthError(err?.message || ''));
    } finally {
      setIsSendingReset(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-slate-50 font-sans select-none" dir="rtl">
      {/* Right Side: Login Form (In RTL, this is on the right) */}
      <div className="w-full lg:w-[48%] xl:w-[45%] flex-1 lg:flex-none flex flex-col justify-between p-6 sm:p-10 lg:p-12 xl:p-16 bg-white z-10 relative">
        {/* Center Content */}
        <div className="w-full max-w-md mx-auto my-auto py-6">
          {/* Company Brand Header */}
          <div className="mb-8 flex flex-col items-center text-center">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white p-1 border-2 border-amber-500/30 overflow-hidden flex items-center justify-center shadow-md mb-3">
              <img
                src={marsiliaLogo}
                alt="Marseilia Travel Logo"
                className="w-full h-full object-cover rounded-full"
              />
            </div>

            {/* Company Brand Title */}
            <div className="flex flex-col items-center justify-center text-center" dir="ltr">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight leading-tight">
                MARSEILIA
              </span>
              <span className="text-xs sm:text-sm font-black text-[#ea8c16] tracking-[0.25em] uppercase -mt-0.5">
                TRAVEL
              </span>
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-center gap-2.5 text-rose-700 text-xs font-medium">
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-emerald-700 text-xs font-medium">
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                الإيميل
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                inputMode="email"
                required
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#ea8c16] focus:bg-white focus:ring-4 focus:ring-[#ea8c16]/10 rounded-xl text-slate-800 text-sm font-medium transition outline-none"
                dir="ltr"
              />
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#ea8c16] focus:bg-white focus:ring-4 focus:ring-[#ea8c16]/10 rounded-xl text-slate-800 text-sm font-medium transition outline-none"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 left-0 pl-3.5 pr-2 flex items-center text-slate-400 hover:text-slate-600 transition cursor-pointer"
                  title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-3 py-3.5 px-6 bg-[#ea8c16] hover:bg-[#d4740e] active:scale-[0.99] text-white font-bold text-sm rounded-xl transition-all duration-200 shadow-lg shadow-amber-600/25 flex items-center justify-center cursor-pointer disabled:opacity-60"
            >
              {isLoading ? (
                <div className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>جاري الدخول...</span>
                </div>
              ) : (
                <span>تسجيل الدخول</span>
              )}
            </button>

            <button
              type="button"
              onClick={handleForgotPassword}
              disabled={isSendingReset}
              className="w-full text-center text-xs font-bold text-slate-500 hover:text-[#ea8c16] transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{isSendingReset ? 'جاري الإرسال...' : 'نسيت كلمة المرور؟'}</span>
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="pt-4 text-center text-xs text-slate-400 font-mono flex items-center justify-center gap-1" dir="ltr">
          <span>All Rights Reserved ©</span>
          <a
            href="https://wa.me/201094910238"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-slate-400 hover:text-[#ea8c16] hover:underline transition-colors cursor-pointer"
            title="WhatsApp: 01094910238"
          >
            eissaivx
          </a>
        </div>
      </div>

      {/* Left Side: Scenic Van Photo & Slogan */}
      <div className="hidden lg:flex lg:w-[52%] xl:w-[55%] relative overflow-hidden bg-slate-900">
        <img
          src={loginHero}
          alt="Marseilla Travel buses at night"
          className="absolute inset-0 w-full h-full object-cover object-center"
          referrerPolicy="no-referrer"
        />

        {/* Gradient overlays for lighting & text contrast */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/45 via-slate-950/25 to-slate-950/72" />
        <div className="absolute inset-0 bg-amber-950/15 mix-blend-multiply" />

        {/* Content overlaid on the photo */}
        <div className="relative z-10 w-full h-full flex flex-col justify-between p-12 text-white">
          {/* Top Logo */}
          <div className="flex justify-start">
            <MarsiliaLogo variant="light" size="lg" alignTravel="start" />
          </div>
        </div>
      </div>
    </div>
  );
}
