import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { BadgeCheck, BadgeX, CalendarDays, Camera, CameraOff, GraduationCap, LogOut, MapPin, Phone, ScanLine } from 'lucide-react';
import { getSupabase, isSupabaseConfigured } from '../services/supabase';
import {
  canAccessSupervisor,
  clearAccessCache,
  loadMyAccess,
  normalizeEmail,
  requestSupervisorAccess,
} from '../services/accessControl';
import { purgeDeviceOperationalData } from '../services/deviceData';
import {
  getSupervisorRecentScans,
  supervisorVerifyStudentCard,
  type SupervisorRecentScan,
} from '../services/studentCards';
import {
  CARD_SUBSCRIPTION_STATUS_LABEL,
  cardShortCode,
  parseScannedCardInput,
  type CardVerification,
} from '../utils/studentCard';
import { studentPhotoInitials, studentPhotoUrlCandidates } from '../utils/studentPhoto';
import { Button, Field, inputClass } from './ui/primitives';
import { marsiliaLogo } from '../assets/images';
import AppFooter from './AppFooter';

/**
 * Supervisor landing page (/supervisor). Unlike the public /verify page,
 * this one needs a signed-in account granted the supervisor section (or
 * admin/owner): the supervisor scans the student's QR with the phone
 * camera — or types the printed short code — and every scan is logged
 * under his email. The database RPC re-checks the permission, so this
 * screen's gate is convenience, not security.
 */

type Phase = 'loading' | 'signedOut' | 'denied' | 'pending' | 'rejected' | 'ready' | 'configError';
type AuthMode = 'login' | 'signup' | 'otp';

function arabicAuthError(raw: string): string {
  const message = (raw || '').toLowerCase();
  if (message.includes('invalid login credentials')) return 'الإيميل أو كلمة المرور غير صحيحة.';
  if (message.includes('email not confirmed')) return 'الإيميل لسه مش متفعّل. اكتب كود التفعيل اللي وصلك على الإيميل.';
  if (message.includes('already registered') || message.includes('already exists')) return 'الإيميل ده مسجل بالفعل. سجّل دخول.';
  if (message.includes('password') && (message.includes('least') || message.includes('weak') || message.includes('short'))) return 'كلمة المرور قصيرة أو ضعيفة.';
  if (message.includes('invalid') && (message.includes('otp') || message.includes('token') || message.includes('code'))) return 'كود التفعيل غير صحيح أو انتهت صلاحيته.';
  if (message.includes('signups not allowed') || message.includes('signup is disabled')) return 'إنشاء الحسابات مقفول حاليًا. تواصل مع صاحب المنظومة.';
  if (message.includes('rate limit') || message.includes('too many')) return 'محاولات كتير في وقت قصير. استنى دقيقة وحاول تاني.';
  if (message.includes('failed to fetch') || message.includes('network')) return 'مفيش اتصال بالنت. اتأكد من الشبكة وحاول تاني.';
  return 'تعذر تسجيل الدخول. اتأكد من الإيميل وكلمة المرور وحاول تاني.';
}

function formatPaymentDate(value: string): string {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '—';
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
}

export default function SupervisorView() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [supervisorEmail, setSupervisorEmail] = useState('');
  const [error, setError] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [cameraState, setCameraState] = useState<'off' | 'starting' | 'on' | 'denied' | 'unsupported'>('off');
  const [result, setResult] = useState<CardVerification | null>(null);
  const [scanError, setScanError] = useState('');
  const [recent, setRecent] = useState<SupervisorRecentScan[]>([]);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [photoLoaded, setPhotoLoaded] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraState((state) => (state === 'on' || state === 'starting' ? 'off' : state));
  }, []);

  const refreshRecent = useCallback(async () => {
    try {
      setRecent(await getSupervisorRecentScans());
    } catch {
      /* the scan itself matters more than the list */
    }
  }, []);

  const runScan = useCallback(
    async (rawInput: string) => {
      if (busyRef.current) return;
      const parsed = parseScannedCardInput(rawInput);
      if (!parsed) {
        setScanError('الكود ده مش مفهوم. امسح QR الكارنيه أو اكتب الكود القصير زي MT-0042-K7QX.');
        return;
      }
      busyRef.current = true;
      setIsScanning(true);
      setScanError('');
      try {
        const verification = await supervisorVerifyStudentCard(parsed);
        setResult(verification);
        setPhotoIndex(0);
        setPhotoLoaded(false);
        stopCamera();
        void refreshRecent();
      } catch (err: any) {
        setScanError(err?.message || 'تعذر التحقق من الكارنيه. اتأكد من النت وحاول تاني.');
      } finally {
        busyRef.current = false;
        setIsScanning(false);
      }
    },
    [refreshRecent, stopCamera]
  );

  const startCamera = useCallback(async () => {
    setScanError('');
    const Detector = (window as any).BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('unsupported');
      return;
    }
    setCameraState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setCameraState('on');
      const detector = new Detector({ formats: ['qr_code'] });
      scanTimerRef.current = window.setInterval(async () => {
        if (busyRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          const value = codes?.[0]?.rawValue;
          if (value) void runScan(String(value));
        } catch {
          /* a frame that fails to decode is normal; keep scanning */
        }
      }, 350);
    } catch {
      setCameraState('denied');
    }
  }, [runScan]);

  useEffect(() => stopCamera, [stopCamera]);

  // Session + permission gate.
  useEffect(() => {
    if (!isSupabaseConfigured() || !getSupabase()) {
      setPhase('configError');
      return;
    }
    const client = getSupabase()!;
    let alive = true;
    const resolve = async (sessionEmail: string | null, displayName = '') => {
      if (!alive) return;
      if (!sessionEmail) {
        setSupervisorEmail('');
        setPhase('signedOut');
        return;
      }
      setSupervisorEmail(normalizeEmail(sessionEmail));
      const access = await loadMyAccess(sessionEmail);
      if (!alive) return;
      if (access.ok && canAccessSupervisor(access.row)) {
        setPhase('ready');
        void refreshRecent();
        return;
      }
      if (!access.ok && access.reason === 'pending') {
        setPhase('pending');
        return;
      }
      if (!access.ok && access.reason === 'rejected') {
        setPhase('rejected');
        return;
      }
      if (!access.ok && access.reason === 'no-row') {
        // Confirmed account with no row yet: file the supervisor request.
        // The database only ever creates this account's own pending row.
        const requested = await requestSupervisorAccess(displayName);
        if (!alive) return;
        if (requested.ok && requested.status === 'pending') {
          setPhase('pending');
          return;
        }
        if (requested.ok && requested.status === 'rejected') {
          setPhase('rejected');
          return;
        }
        if (requested.ok && requested.status === 'approved') {
          const again = await loadMyAccess(sessionEmail);
          if (!alive) return;
          if (again.ok && canAccessSupervisor(again.row)) {
            setPhase('ready');
            void refreshRecent();
            return;
          }
        }
        setError(requested.message);
      }
      setPhase('denied');
    };
    client.auth
      .getSession()
      .then(({ data }) =>
        void resolve(
          data.session?.user?.email ?? null,
          String(data.session?.user?.user_metadata?.display_name || '')
        )
      )
      .catch(() => void resolve(null));
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      setTimeout(
        () =>
          void resolve(
            session?.user?.email ?? null,
            String(session?.user?.user_metadata?.display_name || '')
          ),
        0
      );
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, [refreshRecent]);

  const handleSignIn = async (event: FormEvent) => {
    event.preventDefault();
    const client = getSupabase();
    if (!client) return;
    setIsSigningIn(true);
    setError('');
    try {
      const { error: signInError } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (signInError) setError(arabicAuthError(signInError.message));
    } catch (err: any) {
      setError(arabicAuthError(err?.message || ''));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignUp = async (event: FormEvent) => {
    event.preventDefault();
    const client = getSupabase();
    if (!client) return;
    setIsSigningIn(true);
    setError('');
    try {
      const { data, error: signUpError } = await client.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { data: { display_name: name.trim() } },
      });
      if (signUpError) {
        setError(arabicAuthError(signUpError.message));
      } else if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError('الإيميل ده مسجل بالفعل. سجّل دخول.');
        setAuthMode('login');
      } else if (!data.session) {
        setOtpCode('');
        setAuthMode('otp');
      }
      // With a session, the auth listener files the pending request.
    } catch (err: any) {
      setError(arabicAuthError(err?.message || ''));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleVerifyOtp = async (event: FormEvent) => {
    event.preventDefault();
    const client = getSupabase();
    if (!client) return;
    setIsSigningIn(true);
    setError('');
    try {
      const { error: verifyError } = await client.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: otpCode.trim(),
        type: 'signup',
      });
      if (verifyError) setError(arabicAuthError(verifyError.message));
      // On success the auth listener files the pending request.
    } catch (err: any) {
      setError(arabicAuthError(err?.message || ''));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleResendOtp = async () => {
    const client = getSupabase();
    if (!client) return;
    setIsSigningIn(true);
    setError('');
    try {
      const { error: resendError } = await client.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
      });
      if (resendError) setError(arabicAuthError(resendError.message));
    } catch (err: any) {
      setError(arabicAuthError(err?.message || ''));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    stopCamera();
    setResult(null);
    clearAccessCache();
    purgeDeviceOperationalData();
    try {
      await getSupabase()?.auth.signOut();
    } catch {
      /* the local session is gone either way */
    }
    setPhase('signedOut');
    setSupervisorEmail('');
  };

  const photoCandidates = studentPhotoUrlCandidates(result?.photoUrl);
  const photoSrc = photoCandidates[photoIndex] ?? '';

  return (
    <div className="flex min-h-screen w-full flex-col bg-canvas font-sans text-ink antialiased" dir="rtl">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 py-8">
        <img
          src={marsiliaLogo}
          alt=""
          className="mx-auto h-20 w-20 rounded-full border border-line object-cover shadow-sm"
        />
        <p className="mt-3 text-center text-xl font-extrabold">مارسيليا ترافيل</p>
        <p className="mt-1 text-center text-sm font-bold text-muted">لخدمات النقل</p>

        {phase === 'loading' && (
          <p className="mt-10 text-center text-sm font-bold text-muted" role="status">جاري التحميل…</p>
        )}

        {phase === 'configError' && (
          <div className="mt-10 rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
            <p className="font-extrabold text-danger-700">المنظومة مش مربوطة بقاعدة البيانات على الجهاز ده.</p>
          </div>
        )}

        {phase === 'signedOut' && authMode === 'login' && (
          <form onSubmit={handleSignIn} className="mt-8 space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
            {error ? (
              <div className="rounded-lg border border-danger-700/20 bg-danger-50 px-3.5 py-3 text-sm text-danger-700" role="alert">{error}</div>
            ) : null}
            <Field label="الإيميل" htmlFor="supervisor-email">
              <input id="supervisor-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" inputMode="email" required className={inputClass} dir="ltr" />
            </Field>
            <Field label="كلمة المرور" htmlFor="supervisor-password">
              <input id="supervisor-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required className={inputClass} dir="ltr" />
            </Field>
            <Button type="submit" variant="primary" size="lg" disabled={isSigningIn} className="w-full">
              {isSigningIn ? 'جاري الدخول…' : 'تسجيل الدخول'}
            </Button>
            <Button type="button" variant="secondary" size="lg" disabled={isSigningIn} className="w-full" onClick={() => { setError(''); setAuthMode('signup'); }}>
              إنشاء حساب
            </Button>
          </form>
        )}

        {phase === 'signedOut' && authMode === 'signup' && (
          <form onSubmit={handleSignUp} className="mt-8 space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
            {error ? (
              <div className="rounded-lg border border-danger-700/20 bg-danger-50 px-3.5 py-3 text-sm text-danger-700" role="alert">{error}</div>
            ) : null}
            <Field label="الاسم" htmlFor="supervisor-name">
              <input id="supervisor-name" type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required className={inputClass} />
            </Field>
            <Field label="الإيميل" htmlFor="supervisor-signup-email">
              <input id="supervisor-signup-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" required className={inputClass} dir="ltr" />
            </Field>
            <Field label="كلمة المرور" htmlFor="supervisor-signup-password">
              <input id="supervisor-signup-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={10} required className={inputClass} dir="ltr" />
            </Field>
            <Button type="submit" variant="primary" size="lg" disabled={isSigningIn} className="w-full">
              {isSigningIn ? 'جاري الإنشاء…' : 'إنشاء حساب'}
            </Button>
            <Button type="button" variant="secondary" size="lg" disabled={isSigningIn} className="w-full" onClick={() => { setError(''); setAuthMode('login'); }}>
              تسجيل الدخول
            </Button>
          </form>
        )}

        {phase === 'signedOut' && authMode === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="mt-8 space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
            {error ? (
              <div className="rounded-lg border border-danger-700/20 bg-danger-50 px-3.5 py-3 text-sm text-danger-700" role="alert">{error}</div>
            ) : null}
            <p className="text-center text-sm font-bold text-muted" dir="ltr">{email.trim().toLowerCase()}</p>
            <Field label="كود التفعيل" htmlFor="supervisor-otp">
              <input id="supervisor-otp" type="text" value={otpCode} onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required className={`${inputClass} text-center tracking-[0.4em]`} dir="ltr" />
            </Field>
            <Button type="submit" variant="primary" size="lg" disabled={isSigningIn || otpCode.length !== 6} className="w-full">
              {isSigningIn ? 'جاري التفعيل…' : 'تفعيل الحساب'}
            </Button>
            <Button type="button" variant="secondary" size="lg" disabled={isSigningIn} className="w-full" onClick={handleResendOtp}>
              إعادة إرسال الكود
            </Button>
          </form>
        )}

        {(phase === 'pending' || phase === 'rejected') && (
          <div className="mt-8 rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
            <p className="text-lg font-extrabold">
              {phase === 'pending' ? 'حسابك بانتظار موافقة صاحب المنظومة' : 'طلب إنشاء الحساب اترفض'}
            </p>
            <p className="mt-2 text-sm text-muted" dir="ltr">{supervisorEmail}</p>
            <Button type="button" variant="secondary" size="lg" onClick={handleSignOut} className="mt-4 w-full">
              تسجيل الخروج
            </Button>
          </div>
        )}

        {phase === 'denied' && (
          <div className="mt-8 rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
            <p className="text-lg font-extrabold text-danger-700">الحساب ده مش مشرف</p>
            <p className="mt-2 text-sm text-muted" dir="ltr">{supervisorEmail}</p>
            <Button type="button" variant="secondary" size="lg" onClick={handleSignOut} className="mt-4 w-full">
              تسجيل الخروج
            </Button>
          </div>
        )}

        {phase === 'ready' && (
          <>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-xs font-bold text-muted" dir="ltr">{supervisorEmail}</p>
              <button type="button" onClick={handleSignOut} className="flex min-h-10 items-center gap-1.5 text-sm font-bold text-brand-700">
                <LogOut className="h-4 w-4" /> خروج
              </button>
            </div>

            <section className="mt-2 rounded-2xl border border-line bg-surface p-4 shadow-card">
              <div className="relative overflow-hidden rounded-xl bg-ink/90">
                <video ref={videoRef} playsInline muted className={`aspect-[4/3] w-full object-cover ${cameraState === 'on' ? '' : 'hidden'}`} />
                {cameraState !== 'on' && (
                  <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 text-center text-white/80">
                    {cameraState === 'denied' || cameraState === 'unsupported' ? <CameraOff className="h-8 w-8" /> : <Camera className="h-8 w-8" />}
                    {cameraState !== 'off' && (
                      <p className="px-4 text-sm font-bold">
                        {cameraState === 'starting'
                          ? 'جاري فتح الكاميرا…'
                          : cameraState === 'denied'
                            ? 'الكاميرا مقفولة.'
                            : 'المتصفح ده مش بيدعم مسح QR بالكاميرا.'}
                      </p>
                    )}
                  </div>
                )}
              </div>
              {cameraState === 'on' ? (
                <Button type="button" variant="secondary" size="lg" onClick={stopCamera} className="mt-3 w-full">اقفل الكاميرا</Button>
              ) : (
                <Button type="button" variant="primary" size="lg" onClick={startCamera} disabled={cameraState === 'starting'} className="mt-3 w-full">
                  <ScanLine className="h-5 w-5" /> افتح الكاميرا وامسح
                </Button>
              )}

              <form
                className="mt-4 flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void runScan(manualCode);
                }}
              >
                <input
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  className={inputClass}
                  dir="ltr"
                  aria-label="الكود القصير للكارنيه"
                />
                <Button type="submit" variant="secondary" size="lg" disabled={isScanning}>
                  {isScanning ? 'جاري…' : 'تحقق'}
                </Button>
              </form>
              {scanError ? (
                <div className="mt-3 rounded-lg border border-danger-700/20 bg-danger-50 px-3.5 py-3 text-sm text-danger-700" role="alert">{scanError}</div>
              ) : null}
            </section>

            {result && !result.found && (
              <div className="mt-4 rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
                <p className="text-4xl" aria-hidden>✕</p>
                <p className="mt-2 text-lg font-extrabold text-danger-700">كارنيه غير معروف</p>
              </div>
            )}

            {result && result.found && (
              <section className="mt-4 overflow-hidden rounded-3xl border border-line bg-surface shadow-card">
                <div className={`px-5 py-3.5 text-center text-lg font-extrabold tracking-wide text-white ${result.valid ? 'bg-emerald-600' : 'bg-danger-700'}`}>
                  {result.valid ? 'كارنيه ساري ✓' : result.cardStatus === 'revoked' ? 'كارنيه ملغي ✕' : 'كارنيه غير ساري للترم الحالي ✕'}
                </div>
                <div className="flex flex-col items-center px-5 pb-5 pt-6">
                  <span className="relative flex h-40 w-40 items-center justify-center overflow-hidden rounded-full border-4 border-brand-50 bg-brand-50 text-4xl font-extrabold text-brand-800 shadow-card ring-1 ring-line">
                    {studentPhotoInitials(result.studentName)}
                    {photoSrc ? (
                      <img
                        key={photoSrc}
                        src={photoSrc}
                        alt={`الصورة الشخصية لـ ${result.studentName}`}
                        referrerPolicy="no-referrer"
                        onError={() => { setPhotoLoaded(false); setPhotoIndex((i) => i + 1); }}
                        onLoad={(event) => {
                          if (event.currentTarget.naturalWidth > 0) setPhotoLoaded(true);
                          else setPhotoIndex((i) => i + 1);
                        }}
                        className={`absolute inset-0 h-full w-full object-cover transition-opacity ${photoLoaded ? 'opacity-100' : 'opacity-0'}`}
                      />
                    ) : null}
                  </span>
                  <p className="mt-4 text-center text-2xl font-extrabold leading-snug">{result.studentName}</p>

                  <p className={`mt-3 flex items-center gap-2 rounded-full px-5 py-2 text-base font-extrabold ${result.idIssued ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-danger-50 text-danger-700 ring-1 ring-danger-700/20'}`}>
                    {result.idIssued ? <BadgeCheck className="h-5 w-5" /> : <BadgeX className="h-5 w-5" />}
                    {result.idIssued ? 'تم إصدار ID' : 'لم يتم إصدار ID'}
                  </p>

                  <dl className="mt-5 w-full divide-y divide-line rounded-2xl border border-line bg-canvas/60 px-4">
                    <div className="flex items-center justify-between gap-3 py-3">
                      <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                        <GraduationCap className="h-4.5 w-4.5 text-brand-700" /> الجامعة
                      </dt>
                      <dd className="text-left text-base font-extrabold">{result.university || '—'}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-3">
                      <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                        <MapPin className="h-4.5 w-4.5 text-brand-700" /> البلد
                      </dt>
                      <dd className="text-left text-base font-extrabold">{result.town || '—'}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-3">
                      <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                        <Phone className="h-4.5 w-4.5 text-brand-700" /> رقم الموبايل
                      </dt>
                      <dd className="text-left text-base font-extrabold">
                        {result.phone ? (
                          <a href={`tel:${result.phone}`} dir="ltr" className="tracking-wide text-brand-700">{result.phone}</a>
                        ) : '—'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 py-3">
                      <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                        <CalendarDays className="h-4.5 w-4.5 text-brand-700" /> تاريخ الدفع
                      </dt>
                      <dd className="text-left text-base font-extrabold">{formatPaymentDate(result.paymentDate)}</dd>
                    </div>
                  </dl>

                  {result.subscriptionStatus && (
                    <p className={`mt-4 rounded-full px-4 py-1.5 text-sm font-extrabold ${result.subscriptionStatus === 'settled' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                      {CARD_SUBSCRIPTION_STATUS_LABEL[result.subscriptionStatus]}
                    </p>
                  )}
                  {result.duplicateWarning && (
                    <div className="mt-4 w-full rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-bold text-amber-800">
                      تنبيه: الكارنيه ده اتمسح قبل كده النهارده
                      {result.scanCountToday > 1 ? ` (${result.scanCountToday} مرات)` : ''}.
                    </div>
                  )}
                  <p className="mt-5 text-xs font-bold tracking-wider text-muted" dir="ltr">
                    {result.serial ? `MT-${String(result.serial).padStart(4, '0')}` : cardShortCode({ token: '', serial: result.serial })}
                  </p>
                  <Button type="button" variant="primary" size="lg" onClick={startCamera} className="mt-4 w-full">
                    <ScanLine className="h-5 w-5" /> امسح اللي بعده
                  </Button>
                </div>
              </section>
            )}

            {recent.length > 0 && (
              <section className="mt-4 rounded-2xl border border-line bg-surface p-4 shadow-card">
                <h2 className="text-sm font-extrabold">مسحاتك النهارده ({recent.length})</h2>
                <ul className="mt-2 divide-y divide-line">
                  {recent.map((scan, index) => (
                    <li key={`${scan.scannedAt}-${index}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="font-bold">{scan.studentName || 'كارنيه غير معروف'}</span>
                      <span className={scan.result === 'valid' ? 'font-bold text-emerald-700' : 'font-bold text-danger-700'}>
                        {scan.result === 'valid' ? 'ساري' : scan.result === 'revoked' ? 'ملغي' : 'غير صالح'}
                        {scan.duplicateWarning ? ' · مكرر' : ''}
                      </span>
                      <span className="text-xs text-muted" dir="ltr">
                        {scan.scannedAt ? new Date(scan.scannedAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
      <AppFooter />
    </div>
  );
}
