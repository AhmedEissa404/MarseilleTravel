import { useEffect, useState } from 'react';
import { verifyStudentCard } from '../services/studentCards';
import {
  CARD_SUBSCRIPTION_STATUS_LABEL,
  cardShortCode,
  type CardVerification,
} from '../utils/studentCard';
import { studentPhotoInitials, studentPhotoUrlCandidates } from '../utils/studentPhoto';
import AppFooter from './AppFooter';

/**
 * Public card verification (/verify/:token). No login: a supervisor scans
 * the QR and compares the photo/name on screen with the person in front of
 * him. The RPC behind this returns no phone, amounts or receipt — only
 * what is printed on the card plus validity and duplicate-scan warning.
 */
export default function VerifyCardView({ token }: { token: string }) {
  const [result, setResult] = useState<CardVerification | null>(null);
  const [error, setError] = useState('');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [photoLoaded, setPhotoLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const verification = await verifyStudentCard(token);
        if (!cancelled) setResult(verification);
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || 'مش قادر أتحقق من الكارنيه دلوقتي. اتأكد من النت وحاول تاني.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const photoCandidates = studentPhotoUrlCandidates(result?.photoUrl);
  const photoSrc = photoCandidates[photoIndex] ?? '';

  return (
    <div className="flex min-h-screen w-full flex-col bg-canvas font-sans text-ink antialiased" dir="rtl">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center px-4 py-10">
        <p className="text-sm font-bold text-muted">مارسيليا ترافيل للسياحة والسفر</p>
        <h1 className="mt-1 text-xl font-extrabold">التحقق من كارنيه طالب</h1>

        {!result && !error && (
          <p className="mt-10 text-sm font-bold text-muted" role="status">
            جاري التحقق من الكارنيه…
          </p>
        )}

        {error && (
          <div className="mt-10 w-full rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
            <p className="text-base font-extrabold text-danger-700">تعذر التحقق</p>
            <p className="mt-2 text-sm text-muted">{error}</p>
          </div>
        )}

        {result && !result.found && (
          <div className="mt-10 w-full rounded-2xl border border-line bg-surface p-5 text-center shadow-card">
            <p className="text-4xl" aria-hidden>✕</p>
            <p className="mt-2 text-lg font-extrabold text-danger-700">كارنيه غير معروف</p>
            <p className="mt-2 text-sm text-muted">
              الرمز ده مش مسجل في النظام. الكارنيه ده مش صالح للركوب.
            </p>
          </div>
        )}

        {result && result.found && (
          <div className="mt-8 w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <div
              className={`px-5 py-3 text-center text-lg font-extrabold text-white ${
                result.valid ? 'bg-emerald-600' : 'bg-danger-700'
              }`}
            >
              {result.valid
                ? 'كارنيه ساري ✓'
                : result.cardStatus === 'revoked'
                  ? 'كارنيه ملغي ✕'
                  : 'كارنيه غير ساري للترم الحالي ✕'}
            </div>

            <div className="flex flex-col items-center px-5 py-5">
              <span className="relative flex h-36 w-36 items-center justify-center overflow-hidden rounded-2xl border border-line bg-brand-50 text-3xl font-extrabold text-brand-800">
                {studentPhotoInitials(result.studentName)}
                {photoSrc ? (
                  <img
                    key={photoSrc}
                    src={photoSrc}
                    alt={`الصورة الشخصية لـ ${result.studentName}`}
                    referrerPolicy="no-referrer"
                    onError={() => {
                      setPhotoLoaded(false);
                      setPhotoIndex((index) => index + 1);
                    }}
                    onLoad={(event) => {
                      if (event.currentTarget.naturalWidth > 0) setPhotoLoaded(true);
                      else setPhotoIndex((index) => index + 1);
                    }}
                    className={`absolute inset-0 h-full w-full object-cover transition-opacity ${
                      photoLoaded ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                ) : null}
              </span>

              <p className="mt-4 text-center text-xl font-extrabold leading-snug">
                {result.studentName}
              </p>
              <p className="mt-1 text-sm font-bold text-muted">
                {result.university}
                {result.subscriptionType ? ` · ${result.subscriptionType}` : ''}
              </p>
              <p className="mt-1 text-sm text-muted">
                {result.termName}
                {result.termYear ? ` · ${result.termYear}` : ''}
              </p>

              {result.subscriptionStatus && (
                <p
                  className={`mt-4 rounded-full px-4 py-1.5 text-sm font-extrabold ${
                    result.subscriptionStatus === 'settled'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {CARD_SUBSCRIPTION_STATUS_LABEL[result.subscriptionStatus]}
                </p>
              )}

              {result.duplicateWarning && (
                <div className="mt-4 w-full rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-center text-sm font-bold text-amber-800">
                  تنبيه: الكارنيه ده اتمسح قبل كده النهارده
                  {result.scanCountToday > 1 ? ` (${result.scanCountToday} مرات)` : ''}.
                  اتأكد إن اللي واقف قدامك هو صاحب الصورة.
                </div>
              )}

              <p className="mt-5 text-xs font-bold tracking-wider text-muted" dir="ltr">
                {cardShortCode({ token, serial: result.serial })}
              </p>
              <p className="mt-2 text-center text-xs text-muted">
                قارن الصورة والاسم بالطالب اللي قدامك قبل الركوب.
              </p>
            </div>
          </div>
        )}
      </main>
      <AppFooter />
    </div>
  );
}
