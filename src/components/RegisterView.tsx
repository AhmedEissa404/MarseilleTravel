import { useEffect, useState } from 'react';
import { marsiliaLogo } from '../assets/images';
import AppFooter from './AppFooter';
import { REGISTER_FORM_EMBED_URL, REGISTER_FORM_URL } from '../utils/registerForm';
import { fetchRegistrationFormLink } from '../services/registrationForm';

/**
 * Branded shell around the Google subscription form. Uploads and responses
 * stay on Google; this page only carries the company identity.
 */
export default function RegisterView() {
  const [embedUrl, setEmbedUrl] = useState(REGISTER_FORM_EMBED_URL);
  const [openUrl, setOpenUrl] = useState(REGISTER_FORM_URL);
  useEffect(() => {
    let alive = true;
    fetchRegistrationFormLink().then((link) => {
      if (!alive) return;
      // Only swap when the stored link really differs: setting the same
      // iframe src again reloads the Google form a second time.
      setEmbedUrl((current) => (current === link.embedUrl ? current : link.embedUrl));
      setOpenUrl((current) => (current === link.openUrl ? current : link.openUrl));
    });
    return () => { alive = false; };
  }, []);
  return (
    <div className="flex min-h-dvh w-full flex-col bg-canvas font-sans text-ink antialiased" dir="rtl">
      <header className="px-4 pb-2 pt-6">
        <img
          src={marsiliaLogo}
          alt=""
          className="mx-auto h-20 w-20 rounded-full border border-line object-cover shadow-sm"
        />
        <p className="mt-3 text-center text-xl font-extrabold">مارسيليا ترافيل</p>
        <p className="mt-1 text-center text-sm font-bold text-muted">لخدمات النقل</p>
        <p className="mt-3 text-center">
          <a
            href={openUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-bold text-brand-700 hover:text-brand-900 hover:underline"
          >
            فتح الفورم
          </a>
        </p>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 px-2 pb-4 sm:px-4">
        <iframe
          src={embedUrl}
          title="فورم الاشتراك"
          className="min-h-[70dvh] w-full flex-1 rounded-2xl border border-line bg-surface shadow-card"
          loading="eager"
        />
      </main>
      <AppFooter />
    </div>
  );
}
