import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { BrandLoader } from './BrandLoader';
import { ArrowRight, BadgeCheck, BadgeX, CalendarDays, Camera, CameraOff, ChevronDown, GraduationCap, LogOut, MapPin, Phone, ScanLine, Wallet } from 'lucide-react';
import { getSupabase, isSupabaseConfigured } from '../services/supabase';
import {
  canAccessSupervisor,
  clearAccessCache,
  loadMyAccess,
  normalizeEmail,
  renewSupervisorActivationCode,
  requestSupervisorAccess,
  supervisorUsernameAvailable,
  verifySupervisorActivationCode,
} from '../services/accessControl';
import {
  isSupervisorUsernameEmail,
  supervisorLoginEmail,
  supervisorAuthErrorMessage,
  supervisorUsernameAvailabilityState,
  supervisorUsernameFromEmail,
  supervisorUsernameToEmail,
  validateSupervisorUsername,
} from '../utils/supervisorUsername';
import { purgeDeviceOperationalData } from '../services/deviceData';
import { getSupervisorRecentScans, supervisorVerifyStudentCard, type SupervisorRecentScan } from '../services/studentCards';
import {
  cardShortCode,
  parseScannedCardInput,
  type CardVerification,
} from '../utils/studentCard';
import { studentPhotoInitials, studentPhotoLargeUrlCandidates, studentPhotoUrlCandidates } from '../utils/studentPhoto';
import StudentPhotoZoom from './StudentPhotoZoom';
import { Button, Field, inputClass } from './ui/primitives';
import { marsiliaLogo } from '../assets/images';
import AppFooter from './AppFooter';
import UsernameAvailability from './UsernameAvailability';

/**
 * Supervisor landing page (/supervisor). Unlike the public /verify page,
 * this one needs a signed-in account granted the supervisor section (or
 * admin/owner): the supervisor scans the student's QR with the phone
 * camera — or types the printed short code — and every scan is logged
 * under his email. The database RPC re-checks the permission, so this
 * screen's gate is convenience, not security.
 */

type Phase = 'loading' | 'signedOut' | 'denied' | 'pending' | 'rejected' | 'ready' | 'configError';
type AuthMode = 'login' | 'signup';

function formatMoney(value: number): string {
  return `${Number(value || 0).toLocaleString('ar-EG')} جنيه`;
}

function formatPaymentDate(value: string): string {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '—';
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatScanTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return date.toLocaleTimeString('ar-EG', {
    hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo',
  });
}

function supervisorLabel(name: string, email: string): string {
  return name || supervisorUsernameFromEmail(email) || email || 'مشرف';
}

export default function SupervisorView() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [usernameState, setUsernameState] = useState<'idle' | 'checking' | 'available' | 'taken' | 'unknown'>('idle');
  const [password, setPassword] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [activationError, setActivationError] = useState('');
  const [activationNotice, setActivationNotice] = useState('');
  const [supervisorEmail, setSupervisorEmail] = useState('');
  const [error, setError] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [cameraState, setCameraState] = useState<'off' | 'starting' | 'on' | 'denied' | 'unsupported'>('off');
  const [result, setResult] = useState<CardVerification | null>(null);
  const [scanError, setScanError] = useState('');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const [photoZoomOpen, setPhotoZoomOpen] = useState(false);
  const [todayScans, setTodayScans] = useState<SupervisorRecentScan[]>([]);
  const [todayOpen, setTodayOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  const resolvingRef = useRef<{ email: string; promise: Promise<void> } | null>(null);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraState((state) => (state === 'on' || state === 'starting' ? 'off' : state));
  }, []);

  const loadTodayScans = useCallback(async () => {
    try {
      setTodayScans(await getSupervisorRecentScans());
    } catch {
      // The list is a heads-up only; scanning itself must keep working
      // before the migration that widens it to every supervisor runs.
    }
  }, []);

  const runScan = useCallback(
    async (rawInput: string) => {
      if (busyRef.current) return;
      const parsed = parseScannedCardInput(rawInput);
      if (!parsed) {
        setScanError('الكود ده مش مفهوم. امسح QR الكارنيه أو اكتب الكود زي MT000042.');
        return;
      }
      busyRef.current = true;
      setIsScanning(true);
      setScanError('');
      try {
        const verification = await supervisorVerifyStudentCard(parsed);
        setResult(verification);
        void loadTodayScans();
        setPhotoIndex(0);
        setPhotoLoaded(false);
        stopCamera();
      } catch (err: any) {
        setScanError(err?.message || 'تعذر التحقق من الكارنيه. اتأكد من النت وحاول تاني.');
      } finally {
        busyRef.current = false;
        setIsScanning(false);
      }
    },
    [loadTodayScans, stopCamera]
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

  useEffect(() => {
    if (phase !== 'ready') return;
    void loadTodayScans();
    const timer = window.setInterval(() => void loadTodayScans(), 60_000);
    return () => window.clearInterval(timer);
  }, [phase, loadTodayScans]);

  // Session + permission gate.
  const resolveSessionInner = useCallback(
    async (sessionEmail: string | null) => {
      if (!sessionEmail) {
        setSupervisorEmail('');
        setPhase('signedOut');
        return;
      }
      setSupervisorEmail(normalizeEmail(sessionEmail));
      const access = await loadMyAccess(sessionEmail);
      if (access.ok && canAccessSupervisor(access.row)) {
        setPhase('ready');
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
      if (!access.ok && (access.reason === 'no-row' || access.reason === 'offline' || access.reason === 'error') && isSupervisorUsernameEmail(sessionEmail)) {
        // Fresh username account: file the pending request (the database
        // creates only this account's own row + activation code).
        const requested = await requestSupervisorAccess();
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
          if (again.ok && canAccessSupervisor(again.row)) {
            setPhase('ready');
            return;
          }
        }
        setError(requested.message);
      }
      setPhase('denied');
    },
    []
  );

  // The auth listener and an explicit post-signup resolve can fire for
  // the same session at once; share one in-flight resolve per email so
  // the pending request is filed once and the phase lands reliably.
  const resolveSession = useCallback(
    (sessionEmail: string | null): Promise<void> => {
      const key = sessionEmail ? normalizeEmail(sessionEmail) : '';
      if (resolvingRef.current?.email === key) return resolvingRef.current.promise;
      const promise = resolveSessionInner(sessionEmail).finally(() => {
        if (resolvingRef.current?.promise === promise) resolvingRef.current = null;
      });
      resolvingRef.current = { email: key, promise };
      return promise;
    },
    [resolveSessionInner]
  );

  useEffect(() => {
    if (!isSupabaseConfigured() || !getSupabase()) {
      setPhase('configError');
      return;
    }
    const client = getSupabase()!;
    client.auth
      .getSession()
      .then(({ data }) => void resolveSession(data.session?.user?.email ?? null))
      .catch(() => void resolveSession(null));
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => void resolveSession(session?.user?.email ?? null), 0);
    });
    return () => listener.subscription.unsubscribe();
  }, [resolveSession]);

  // Live username availability with the green check.
  const usernameCheck = validateSupervisorUsername(username, { requireDigit: false });
  useEffect(() => {
    if (authMode !== 'signup' || !usernameCheck.ok) {
      setUsernameState('idle');
      return;
    }
    setUsernameState('checking');
    let alive = true;
    const timer = window.setTimeout(() => {
      void supervisorUsernameAvailable(usernameCheck.username, false).then((available) => {
        // null = the check failed (e.g. RPC missing pre-reset): show
        // neither the check nor «موجود بالفعل», and do not block submit.
        if (alive) setUsernameState(supervisorUsernameAvailabilityState(available));
      });
    }, 400);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // usernameCheck is derived from username; depend on the raw value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authMode, username]);

  const handleSignIn = async (event: FormEvent) => {
    event.preventDefault();
    const client = getSupabase();
    if (!client) return;
    setIsSigningIn(true);
    setError('');
    try {
      const { error: signInError } = await client.auth.signInWithPassword({
        email: supervisorLoginEmail(identifier),
        password,
      });
      if (signInError) setError(supervisorAuthErrorMessage(signInError.message));
    } catch (err: any) {
      setError(supervisorAuthErrorMessage(err?.message || ''));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignUp = async (event: FormEvent) => {
    event.preventDefault();
    const client = getSupabase();
    if (!client) return;
    if (!usernameCheck.ok) {
      setError(usernameCheck.message);
      return;
    }
    if (usernameState === 'taken') {
      setError('الاسم ده موجود بالفعل.');
      return;
    }
    setIsSigningIn(true);
    setError('');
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
        // No session back means Confirm email is still ON in Supabase;
        // username accounts have no inbox, so it must be OFF.
        setError(supervisorAuthErrorMessage('email not confirmed'));
      } else {
        setPhase('loading');
        // Resolve explicitly instead of relying only on the auth
        // listener, so signup always lands on the activation-code page.
        await resolveSession(data.session.user?.email ?? supervisorUsernameToEmail(usernameCheck.username));
      }
    } catch (err: any) {
      setError(supervisorAuthErrorMessage(err?.message || ''));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleActivate = async (event: FormEvent) => {
    event.preventDefault();
    setIsSigningIn(true);
    setActivationError('');
    setActivationNotice('');
    try {
      const outcome = await verifySupervisorActivationCode(activationCode);
      if (outcome.result === 'approved') {
        setActivationCode('');
        await resolveSession(supervisorEmail);
      } else {
        setActivationError(outcome.message);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleRenewCode = async () => {
    setIsSigningIn(true);
    setActivationError('');
    setActivationNotice('');
    try {
      const outcome = await renewSupervisorActivationCode();
      if (outcome.ok) setActivationNotice(outcome.message);
      else setActivationError(outcome.message);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    stopCamera();
    setResult(null);
    setTodayScans([]);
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

  const backToScan = () => {
    void loadTodayScans();
    setResult(null);
    setManualCode('');
    setScanError('');
    setPhotoIndex(0);
    setPhotoLoaded(false);
  };

  const photoCandidates = studentPhotoUrlCandidates(result?.photoUrl);
  const photoSrc = photoCandidates[photoIndex] ?? '';
  const photoLargeSrc = studentPhotoLargeUrlCandidates(result?.photoUrl)[photoIndex] ?? photoSrc;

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
          <div className="mt-10"><BrandLoader barOnly /></div>
        )}

        {phase === 'configError' && (
          <div className="mt-10 rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
            <p className="font-extrabold text-danger-700">المنظومة مش مربوطة بقاعدة البيانات على الجهاز ده.</p>
          </div>
        )}

        {phase === 'signedOut' && authMode === 'login' && (
          <form onSubmit={handleSignIn} className="mt-8 space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
            {error ? (
              <div className="rounded-lg border border-danger-700/20 bg-danger-50 px-3.5 py-3 text-sm font-normal text-danger-700" role="alert">{error}</div>
            ) : null}
            <Field label="اسم المستخدم أو الإيميل" htmlFor="supervisor-identifier">
              <input id="supervisor-identifier" type="text" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required className={inputClass} dir="ltr" />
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
              <div className="rounded-lg border border-danger-700/20 bg-danger-50 px-3.5 py-3 text-sm font-normal text-danger-700" role="alert">{error}</div>
            ) : null}
            <Field label="اسم المستخدم" htmlFor="supervisor-username">
              <input id="supervisor-username" type="text" value={username} onChange={(e) => { setUsername(e.target.value); setError(''); }} autoComplete="username" required className={inputClass} dir="ltr" />
              <UsernameAvailability username={username} state={usernameState} />
            </Field>
            <Field label="كلمة المرور" htmlFor="supervisor-signup-password">
              <input id="supervisor-signup-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" minLength={10} required className={inputClass} dir="ltr" />
            </Field>
            <Button type="submit" variant="primary" size="lg" disabled={isSigningIn || usernameState === 'taken' || usernameState === 'checking'} className="w-full">
              {isSigningIn ? 'جاري الإنشاء…' : 'إنشاء حساب'}
            </Button>
            <Button type="button" variant="secondary" size="lg" disabled={isSigningIn} className="w-full" onClick={() => { setError(''); setAuthMode('login'); }}>
              تسجيل الدخول
            </Button>
          </form>
        )}

        {phase === 'pending' && (
          <form onSubmit={handleActivate} className="mt-8 space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card">
            <p className="text-center text-lg font-extrabold">كود التفعيل</p>
            <p className="text-center text-sm font-bold text-muted" dir="ltr">
              {supervisorUsernameFromEmail(supervisorEmail) || supervisorEmail}
            </p>
            {activationError ? (
              <div className="rounded-lg border border-danger-700/20 bg-danger-50 px-3.5 py-3 text-sm font-normal text-danger-700" role="alert">{activationError}</div>
            ) : null}
            {activationNotice ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm font-bold text-emerald-700" role="status">{activationNotice}</div>
            ) : null}
            <Field label="كود التفعيل" htmlFor="supervisor-activation-code">
              <input id="supervisor-activation-code" type="text" value={activationCode} onChange={(e) => setActivationCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required className={`${inputClass} text-center tracking-[0.4em]`} dir="ltr" />
            </Field>
            <Button type="submit" variant="primary" size="lg" disabled={isSigningIn || activationCode.length !== 6} className="w-full">
              {isSigningIn ? 'جاري التفعيل…' : 'تفعيل الحساب'}
            </Button>
            <Button type="button" variant="secondary" size="lg" disabled={isSigningIn} className="w-full" onClick={handleRenewCode}>
              تجديد الكود
            </Button>
            <Button type="button" variant="secondary" size="lg" disabled={isSigningIn} onClick={handleSignOut} className="w-full">
              تسجيل الخروج
            </Button>
          </form>
        )}

        {phase === 'rejected' && (
          <div className="mt-8 rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
            <p className="text-lg font-extrabold">طلب إنشاء الحساب اترفض</p>
            <p className="mt-2 text-sm text-muted" dir="ltr">
              {supervisorUsernameFromEmail(supervisorEmail) || supervisorEmail}
            </p>
            <Button type="button" variant="secondary" size="lg" onClick={handleSignOut} className="mt-4 w-full">
              تسجيل الخروج
            </Button>
          </div>
        )}

        {phase === 'denied' && (
          <div className="mt-8 rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
            <p className="text-lg font-extrabold text-danger-700">{error || 'الحساب ده مش مشرف'}</p>
            <p className="mt-2 text-sm text-muted" dir="ltr">{supervisorEmail}</p>
            <Button type="button" variant="secondary" size="lg" onClick={handleSignOut} className="mt-4 w-full">
              تسجيل الخروج
            </Button>
          </div>
        )}

        {phase === 'ready' && !result && (
          <>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-xs font-bold text-muted" dir="ltr">{supervisorUsernameFromEmail(supervisorEmail) || supervisorEmail}</p>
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
                  <ScanLine className="h-5 w-5" /> فتح الكاميرا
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

            <section className="mt-3 rounded-2xl border border-line bg-surface shadow-card">
              <button
                type="button"
                onClick={() => setTodayOpen((open) => !open)}
                aria-expanded={todayOpen}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-sm font-extrabold text-ink"
              >
                <span>مسحات النهارده ({todayScans.length.toLocaleString('ar-EG')})</span>
                <ChevronDown className={`h-4 w-4 text-muted transition-transform ${todayOpen ? 'rotate-180' : ''}`} />
              </button>
              {todayOpen ? (
                todayScans.length === 0 ? (
                  <p className="border-t border-line px-4 py-3 text-sm text-muted">لسه مفيش مسحات النهارده</p>
                ) : (
                  <ul className="divide-y divide-line border-t border-line">
                    {todayScans.map((scan, index) => (
                      <li key={`${scan.scannedAt}-${scan.serial ?? ''}-${index}`} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold text-ink">{scan.studentName || 'كارنيه غير معروف'}</span>
                          <span className="block truncate text-xs text-muted">
                            {supervisorLabel(scan.supervisorName, scan.supervisorEmail)}
                            {scan.serial ? <span dir="ltr"> · {cardShortCode({ token: '', serial: scan.serial })}</span> : null}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-bold text-muted">{formatScanTime(scan.scannedAt)}</span>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
            </section>
          </>
        )}

        {phase === 'ready' && result && (
          <>
            <div className="mt-4 flex items-center gap-3">
              <button type="button" onClick={backToScan} className="flex min-h-10 items-center gap-1.5 text-sm font-extrabold text-brand-700">
                <ArrowRight className="h-4 w-4" /> رجوع
              </button>
            </div>

            {!result.found ? (
              <section className="mt-2 rounded-3xl border border-line bg-surface p-6 text-center shadow-card">
                <p className="mx-auto flex w-fit items-center gap-2 rounded-full bg-danger-50 px-5 py-2 text-base font-extrabold text-danger-700 ring-1 ring-danger-700/20">
                  <BadgeX className="h-5 w-5" /> غير مسجل
                </p>
                <Button type="button" variant="primary" size="lg" onClick={backToScan} className="mt-6 w-full">
                  <ScanLine className="h-5 w-5" /> استعلام آخر
                </Button>
              </section>
            ) : (
              <section className="mx-auto mt-2 w-full max-w-sm overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
                <div className="flex flex-col items-center px-4 pb-4 pt-4">
                  <button
                    type="button"
                    disabled={!photoLoaded}
                    onClick={() => setPhotoZoomOpen(true)}
                    aria-label="تكبير صورة الطالب"
                    className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-[3px] border-brand-50 bg-brand-50 text-3xl font-extrabold text-brand-800 shadow-card ring-1 ring-line enabled:cursor-zoom-in"
                  >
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
                  </button>
                  <p className="mt-3 text-center text-xl font-extrabold leading-snug">{result.studentName}</p>

                  {result.registered ? (
                    <p className="mt-2 flex items-center gap-1.5 text-sm font-extrabold text-emerald-700">
                      <BadgeCheck className="h-5 w-5" /> الطالب مُسجل
                    </p>
                  ) : (
                    <p className="mt-2 flex items-center gap-1.5 rounded-full bg-danger-50 px-4 py-1.5 text-sm font-extrabold text-danger-700 ring-1 ring-danger-700/20">
                      <BadgeX className="h-5 w-5" /> غير مسجل
                    </p>
                  )}

                  {result.previousScanAt ? (
                    <p className="mt-3 w-full rounded-xl border border-line bg-canvas px-3 py-2.5 text-center text-sm font-bold text-muted">
                      اتمسح النهارده الساعة {formatScanTime(result.previousScanAt)} بواسطة {supervisorLabel(result.previousSupervisorName, result.previousSupervisorEmail)}
                    </p>
                  ) : null}

                  <dl className="mt-4 w-full divide-y divide-line rounded-xl border border-line bg-canvas/60 px-3">
                    <div className="flex items-center justify-between gap-2 py-2">
                      <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                        <GraduationCap className="h-4.5 w-4.5 text-brand-700" /> الجامعة
                      </dt>
                      <dd className="text-left text-sm font-extrabold">{result.university || '—'}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                        <MapPin className="h-4.5 w-4.5 text-brand-700" /> البلد
                      </dt>
                      <dd className="text-left text-sm font-extrabold">{result.town || '—'}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                        <Phone className="h-4.5 w-4.5 text-brand-700" /> رقم الموبايل
                      </dt>
                      <dd className="text-left text-sm font-extrabold">
                        {result.phone ? (
                          <a href={`tel:${result.phone}`} dir="ltr" className="tracking-wide text-brand-700">{result.phone}</a>
                        ) : '—'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                        <CalendarDays className="h-4.5 w-4.5 text-brand-700" /> تاريخ الدفع
                      </dt>
                      <dd className="text-left text-sm font-extrabold">{formatPaymentDate(result.paymentDate)}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                        <Wallet className="h-4.5 w-4.5 text-brand-700" /> سعر الاشتراك
                      </dt>
                      <dd className="text-left text-sm font-extrabold">{result.subscriptionPrice > 0 ? formatMoney(result.subscriptionPrice) : '—'}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <dt className="flex items-center gap-2 text-sm font-bold text-muted">
                        <Wallet className="h-4.5 w-4.5 text-brand-700" /> حالة السداد
                      </dt>
                      <dd className={`text-left text-sm font-extrabold ${result.subscriptionStatus === 'settled' ? 'text-emerald-700' : 'text-danger-700'}`}>
                        {result.subscriptionStatus === 'withdrawn'
                          ? 'سحب الاشتراك'
                          : result.remainingAmount > 0
                            ? `عليه باقي ${formatMoney(result.remainingAmount)}`
                            : result.subscriptionStatus === 'remaining'
                              ? 'عليه باقي'
                              : 'سدد بالكامل'}
                      </dd>
                    </div>
                  </dl>

                  <p className="mt-3 text-xs font-bold tracking-wider text-muted" dir="ltr">
                    {cardShortCode({ token: '', serial: result.serial })}
                  </p>
                  <Button type="button" variant="primary" size="lg" onClick={backToScan} className="mt-3 w-full">
                    <ScanLine className="h-5 w-5" /> استعلام آخر
                  </Button>
                </div>
              </section>
            )}
          </>
        )}
      </main>
      {photoZoomOpen && result ? (
        <StudentPhotoZoom
          src={photoLargeSrc}
          fallbackSrc={photoSrc}
          alt={`الصورة الشخصية لـ ${result.studentName}`}
          onClose={() => setPhotoZoomOpen(false)}
        />
      ) : null}
      <AppFooter />
    </div>
  );
}
