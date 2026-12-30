import { useEffect, useState } from 'react';
import { BrandLoader } from './BrandLoader';
import { verifyStudentCard } from '../services/studentCards';
import {
  CARD_SUBSCRIPTION_STATUS_LABEL,
  cardShortCode,
  type CardVerification,
} from '../utils/studentCard';
import { studentPhotoInitials, studentPhotoLargeUrlCandidates, studentPhotoUrlCandidates } from '../utils/studentPhoto';
import StudentPhotoZoom from './StudentPhotoZoom';
import AppFooter from './AppFooter';
import QRCode from 'qrcode';
import { cardVerificationUrl } from '../utils/studentCard';

/**
 * Public card verification (/verify/:token). No login: a supervisor scans
 * the QR and compares the photo/name on screen with the person in front of
 * him. The RPC behind this returns no phone, amounts or receipt — only
 * what is printed on the card plus whether the student is registered.
 */
export default function VerifyCardView({ token }: { token: string }) {
  const [result, setResult] = useState<CardVerification | null>(null);
  const [error, setError] = useState('');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const [photoZoomOpen, setPhotoZoomOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');

  // The student keeps this page as a screenshot on his phone: a large QR
  // (of this same link) plus the numeric code, for the supervisor to scan.
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(cardVerificationUrl(window.location.origin, token), {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'M',
    })
      .then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(''); });
    return () => { cancelled = true; };
  }, [token]);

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
  const photoLargeSrc = studentPhotoLargeUrlCandidates(result?.photoUrl)[photoIndex] ?? photoSrc;

  return (
    <div className="flex min-h-screen w-full flex-col bg-canvas font-sans text-ink antialiased" dir="rtl">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center px-4 py-10">
        <p className="text-sm font-bold text-muted">مارسيليا ترافيل</p>
        <h1 className="mt-1 text-xl font-extrabold">التحقق من كارنيه طالب</h1>

        {!result && !error && (
          <div className="mt-4">
            <BrandLoader compact label="جاري التحقق من الكارنيه…" />
          </div>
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
            <p className="mt-2 text-lg font-extrabold text-danger-700">غير مسجل</p>
          </div>
        )}

        {result && result.found && (
          <div className="mt-8 w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <p
              className={`px-5 pt-4 text-center text-lg font-extrabold ${
                result.registered ? 'text-emerald-700' : 'text-danger-700'
              }`}
            >
              {result.registered ? 'الطالب مُسجل' : 'غير مسجل'}
            </p>

            <div className="flex flex-col items-center px-5 py-5">
              <button
                type="button"
                disabled={!photoLoaded}
                onClick={() => setPhotoZoomOpen(true)}
                aria-label="تكبير صورة الطالب"
                className="relative flex h-36 w-36 items-center justify-center overflow-hidden rounded-2xl border border-line bg-brand-50 text-3xl font-extrabold text-brand-800 enabled:cursor-zoom-in"
              >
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
              </button>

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

              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR الطالب"
                  className="mt-5 h-64 w-64 max-w-full rounded-2xl border border-line bg-white p-2"
                />
              ) : null}
              <p className="mt-3 text-2xl font-extrabold tracking-wider" dir="ltr">
                {cardShortCode({ token, serial: result.serial })}
              </p>
            </div>
          </div>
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
