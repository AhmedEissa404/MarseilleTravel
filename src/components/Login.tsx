import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Mail } from 'lucide-react';
import { vanLogin, marsiliaLogo } from '../assets/images';
import { getSupabase } from '../services/supabase';
import {
  isOwnerEmail,
  OWNER_EMAIL,
  renewSupervisorActivationCode,
  resolveUsernameLogin,
  supervisorUsernameAvailable,
  verifySupervisorActivationCode,
} from '../services/accessControl';
import {
  supervisorAuthErrorMessage,
  supervisorUsernameAvailabilityState,
  supervisorUsernameFromEmail,
  supervisorUsernameToEmail,
  validateSupervisorUsername,
} from '../utils/supervisorUsername';
import { useAccess } from '../context/AccessContext';
import { Button, Field, inputClass } from './ui/primitives';
import UsernameAvailability from './UsernameAvailability';
import AppFooter from './AppFooter';

/**
 * Main sign-in is by username, like the supervisors. Only the owner signs
 * in with an email. New users create a username account here; it stays
 * pending with no screens until the owner grants screens in Settings and
 * the user enters the 6-digit activation code only the owner can see.
 */

function arabicAuthError(rawMessage: string): string {
  const message = (rawMessage || '').toLowerCase();
  if (message.includes('invalid login credentials')) return 'اسم المستخدم أو كلمة المرور غير صحيحة.';
  if (message.includes('email not confirmed')) return 'الحساب لسه مش مفعّل. اقفل Confirm email في Supabase وحاول تاني.';
  if (message.includes('rate limit') || message.includes('too many')) return 'محاولات كتير في وقت قصير. استنى دقيقة وحاول تاني.';
  if (message.includes('failed to fetch') || message.includes('network')) return 'مفيش اتصال بالنت. اتأكد من الشبكة وحاول تاني.';
  return 'تعذر تسجيل الدخول. اتأكد من اسم المستخدم وكلمة المرور وحاول تاني.';
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('SIGN_IN_TIMEOUT')), ms)
    ),
  ]);
}

export default function Login() {
  const access = useAccess();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [usernameState, setUsernameState] = useState<'idle' | 'checking' | 'available' | 'taken' | 'unknown'>('idle');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [activationCode, setActivationCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);

  const usernameCheck = validateSupervisorUsername(username);
  useEffect(() => {
    if (mode !== 'signup' || !usernameCheck.ok) {
      setUsernameState('idle');
      return;
    }
    setUsernameState('checking');
    let alive = true;
    const timer = window.setTimeout(() => {
      void supervisorUsernameAvailable(usernameCheck.username).then((available) => {
        if (alive) setUsernameState(supervisorUsernameAvailabilityState(available));
      });
    }, 400);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, username]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const client = getSupabase();
    if (!client) {
      setError('المنظومة مش مربوطة بقاعدة البيانات على الجهاز ده.');
      return;
    }
    const clean = identifier.trim().toLowerCase();
    let email = clean;
    if (clean.includes('@')) {
      if (!isOwnerEmail(clean)) {
        setError('الدخول بالإيميل لصاحب المنظومة بس. اكتب اسم المستخدم.');
        return;
      }
    } else {
      email = await resolveUsernameLogin(clean);
    }
    setIsLoading(true);
    try {
      const { error: signInError } = await withTimeout(
        client.auth.signInWithPassword({ email, password }),
        20000
      );
      if (signInError) {
        setError(arabicAuthError(signInError.message));
        setIsLoading(false);
      }
    } catch (err: any) {
      setError(
        err?.message === 'SIGN_IN_TIMEOUT'
          ? 'الدخول ما ردّش في 20 ثانية. اتأكد من النت وحاول تاني.'
          : arabicAuthError(err?.message || '')
      );
      setIsLoading(false);
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const client = getSupabase();
    if (!client) {
      setError('المنظومة مش مربوطة بقاعدة البيانات على الجهاز ده.');
      return;
    }
    if (!usernameCheck.ok) {
      setError(usernameCheck.message);
      return;
    }
    if (usernameState === 'taken') {
      setError('الاسم ده موجود بالفعل.');
      return;
    }
    setIsLoading(true);
    try {
      const { data, error: signUpError } = await client.auth.signUp({
        email: supervisorUsernameToEmail(usernameCheck.username),
        password,
        options: { data: { username: usernameCheck.username } },
      });
      if (signUpError) {
        setError(supervisorAuthErrorMessage(signUpError.message));
      } else if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError('الاسم ده موجود بالفعل.');
        setUsernameState('taken');
      } else if (!data.session) {
        setError(supervisorAuthErrorMessage('email not confirmed'));
      }
      // With a session, AccessContext files the pending request and this
      // screen switches to the activation-code entry.
    } catch (err: any) {
      setError(supervisorAuthErrorMessage(err?.message || ''));
    } finally {
      setIsLoading(false);
    }
  };

  const handleActivate = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setIsLoading(true);
    try {
      const outcome = await verifySupervisorActivationCode(activationCode);
      if (outcome.result === 'approved') {
        setActivationCode('');
        await access.refresh();
      } else {
        setError(outcome.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleRenewCode = async () => {
    setError('');
    setNotice('');
    setIsLoading(true);
    try {
      const outcome = await renewSupervisorActivationCode();
      if (outcome.ok) setNotice(outcome.message);
      else setError(outcome.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setError('');
    setNotice('');
    const target = identifier.trim().toLowerCase();
    if (!isOwnerEmail(target)) {
      setError('نسيت كلمة المرور بالإيميل لصاحب المنظومة بس.');
      return;
    }
    const client = getSupabase();
    if (!client) {
      setError('المنظومة مش مربوطة بقاعدة البيانات على الجهاز ده.');
      return;
    }
    setIsSendingReset(true);
    try {
      const { error: resetError } = await client.auth.resetPasswordForEmail(OWNER_EMAIL, {
        redirectTo: window.location.origin,
      });
      if (resetError) setError(arabicAuthError(resetError.message));
      else setNotice('بعتنالك لينك على الإيميل تحدد منه كلمة مرور جديدة.');
    } catch (err: any) {
      setError(arabicAuthError(err?.message || ''));
    } finally {
      setIsSendingReset(false);
    }
  };

  const passwordField = (id: string, autoComplete: string, minLength?: number) => (
    <Field label="كلمة المرور" htmlFor={id}>
      <div className="relative">
        <input
          id={id}
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={autoComplete}
          minLength={minLength}
          required
          className={`${inputClass} pe-11 text-right`}
          dir="ltr"
        />
        <button
          type="button"
          onClick={() => setShowPassword(!showPassword)}
          className="absolute inset-y-0 start-0 flex w-11 items-center justify-center text-muted transition-colors hover:text-ink"
          aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
        >
          {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
        </button>
      </div>
    </Field>
  );

  const pendingName =
    access.username || supervisorUsernameFromEmail(access.email) || access.email || '';

  return (
    <div className="grid min-h-screen w-full bg-brand-950 font-sans lg:grid-cols-[1.1fr_1fr]" dir="rtl">
      <div className="relative order-1 h-44 overflow-hidden sm:h-56 lg:order-2 lg:h-auto">
        <img
          src={vanLogin}
          alt="أسطول مارسيليا ترافيل"
          className="absolute inset-0 h-full w-full object-cover object-top"
          width={1000}
          height={667}
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-brand-950/25" aria-hidden />
      </div>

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
            </div>
          </div>

          <h1 className="mb-6 text-xl font-bold text-ink">
            {access.status === 'pending'
              ? 'كود التفعيل'
              : access.status === 'rejected'
                ? 'طلب إنشاء الحساب اترفض'
                : mode === 'signup'
                  ? 'إنشاء حساب'
                  : 'تسجيل الدخول'}
          </h1>

          {error ? (
            <div className="mb-4 rounded-lg border border-danger-700/20 bg-danger-50 px-3.5 py-3 text-sm font-normal text-danger-700" role="alert">
              {error}
            </div>
          ) : null}
          {notice ? (
            <div className="mb-4 rounded-lg border border-success-700/20 bg-success-50 px-3.5 py-3 text-sm text-success-700" role="status">
              {notice}
            </div>
          ) : null}

          {access.status === 'pending' ? (
            <form onSubmit={handleActivate} className="space-y-4">
              <p className="text-center text-sm text-muted" dir="ltr">{pendingName}</p>
              <Field label="كود التفعيل" htmlFor="activation-code">
                <input
                  id="activation-code"
                  type="text"
                  value={activationCode}
                  onChange={(e) => setActivationCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  minLength={6}
                  maxLength={6}
                  required
                  className={`${inputClass} text-center tracking-[0.4em]`}
                  dir="ltr"
                />
              </Field>
              <Button type="submit" variant="primary" size="lg" disabled={isLoading || activationCode.length !== 6} className="w-full">
                {isLoading ? 'جاري التفعيل…' : 'تفعيل الحساب'}
              </Button>
              <Button type="button" variant="secondary" size="lg" disabled={isLoading} onClick={handleRenewCode} className="w-full">
                تجديد الكود
              </Button>
              <Button type="button" variant="secondary" size="lg" disabled={isLoading} onClick={() => void access.signOut()} className="w-full">
                تسجيل الخروج
              </Button>
            </form>
          ) : access.status === 'rejected' ? (
            <div className="space-y-4">
              <p className="text-center text-sm text-muted" dir="ltr">{pendingName}</p>
              <Button type="button" variant="secondary" size="lg" onClick={() => void access.signOut()} className="w-full">
                تسجيل الخروج
              </Button>
            </div>
          ) : mode === 'signup' ? (
            <form onSubmit={handleSignUp} className="space-y-4">
              <Field label="اسم المستخدم" htmlFor="signup-username">
                <input
                  id="signup-username"
                  type="text"
                  value={username}
                  onChange={(e) => { setUsername(e.target.value); setError(''); }}
                  autoComplete="username"
                  required
                  className={inputClass}
                  dir="ltr"
                />
                <UsernameAvailability username={username} state={usernameState} />
              </Field>
              {passwordField('signup-password', 'new-password', 10)}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                disabled={isLoading || usernameState === 'taken' || usernameState === 'checking'}
                className="w-full"
              >
                {isLoading ? 'جاري الإنشاء…' : 'إنشاء حساب'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                disabled={isLoading}
                onClick={() => { setError(''); setMode('login'); }}
                className="w-full"
              >
                تسجيل الدخول
              </Button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <Field label="اسم المستخدم" htmlFor="login-identifier">
                <input
                  id="login-identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  required
                  className={inputClass}
                  dir="ltr"
                />
              </Field>
              {passwordField('login-password', 'current-password')}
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
              <Button
                type="button"
                variant="secondary"
                size="lg"
                disabled={isLoading}
                onClick={() => { setError(''); setMode('signup'); }}
                className="w-full"
              >
                إنشاء حساب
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
          )}
          <div className="mt-8">
            <AppFooter />
          </div>
        </div>
      </div>
    </div>
  );
}
