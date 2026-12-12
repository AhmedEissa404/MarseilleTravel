import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Mail } from 'lucide-react';
import { vanLogin, marsiliaLogo } from '../assets/images';
import { getSupabase } from '../services/supabase';
import { Button, Field, inputClass } from './ui/primitives';
import AppFooter from './AppFooter';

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
  return 'تعذر تسجيل الدخول. اتأكد من الإيميل وكلمة المرور وحاول تاني.';
}

/** A sign-in that never answers must not leave the button spinning for ever. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('SIGN_IN_TIMEOUT')), ms)
    ),
  ]);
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
      const { error: signInError } = await withTimeout(
        client.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        }),
        20000
      );
      if (signInError) {
        setError(arabicAuthError(signInError.message));
        setIsLoading(false);
        return;
      }
      // The provider picks the session up and swaps this screen for the app.
    } catch (err: any) {
      setError(
        err?.message === 'SIGN_IN_TIMEOUT'
          ? 'الدخول ما ردّش في 20 ثانية. اتأكد من النت ومن رابط المشروع في .env، وجرب تاني.'
          : arabicAuthError(err?.message || '')
      );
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
    <div className="grid min-h-screen w-full bg-brand-950 font-sans lg:grid-cols-[1.1fr_1fr]" dir="rtl">
      {/* Brand panel: the fleet photo, quiet and full-height on desktop. */}
      <div className="relative order-1 h-44 overflow-hidden sm:h-56 lg:order-2 lg:h-auto">
        <img
          src={vanLogin}
          alt="أسطول مارسيليا ترافيل"
          className="absolute inset-0 h-full w-full object-cover object-top"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-brand-950/25" aria-hidden />
      </div>

      {/* Sign-in panel */}
      <div className="order-2 flex items-center justify-center bg-surface px-5 py-10 sm:px-10 lg:order-1">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3">
            <img
              src={marsiliaLogo}
              alt=""
              className="h-12 w-12 rounded-full border border-line object-cover"
            />
            <div className="leading-tight">
              <p className="text-lg font-bold text-ink">مارسيليا ترافيل</p>
              <p className="text-sm text-muted">منظومة التشغيل والحسابات</p>
            </div>
          </div>

          <h1 className="text-xl font-bold text-ink">تسجيل الدخول</h1>
          <p className="mb-6 mt-1 text-sm text-muted">ادخل بالإيميل وكلمة المرور الخاصة بحسابك.</p>

          {error ? (
            <div className="mb-4 rounded-lg border border-danger-700/20 bg-danger-50 px-3.5 py-3 text-sm text-danger-700" role="alert">
              {error}
            </div>
          ) : null}
          {notice ? (
            <div className="mb-4 rounded-lg border border-success-700/20 bg-success-50 px-3.5 py-3 text-sm text-success-700" role="status">
              {notice}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="الإيميل" htmlFor="login-email">
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                inputMode="email"
                required
                className={inputClass}
                dir="ltr"
              />
            </Field>

            <Field label="كلمة المرور" htmlFor="login-password">
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  className={`${inputClass} pe-11`}
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 end-0 flex w-11 items-center justify-center text-muted transition-colors hover:text-ink"
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </Field>

            <Button type="submit" variant="primary" size="lg" disabled={isLoading} className="w-full">
              {isLoading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  جاري الدخول…
                </>
              ) : (
                'تسجيل الدخول'
              )}
            </Button>

            <button
              type="button"
              onClick={handleForgotPassword}
              disabled={isSendingReset}
              className="flex min-h-10 w-full items-center justify-center gap-1.5 text-sm font-medium text-brand-700 transition-colors hover:text-brand-800 disabled:opacity-55"
            >
              <Mail className="h-4 w-4" />
              {isSendingReset ? 'جاري الإرسال…' : 'نسيت كلمة المرور؟'}
            </button>
          </form>
          <div className="mt-8">
            <AppFooter />
          </div>
        </div>
      </div>
    </div>
  );
}
