import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

/** Full-screen larger view of the student photo; tap backdrop or × to close. */
export default function StudentPhotoZoom({
  src,
  fallbackSrc,
  alt,
  onClose,
}: {
  src: string;
  fallbackSrc?: string;
  alt: string;
  onClose: () => void;
}) {
  const [currentSrc, setCurrentSrc] = useState(src);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!currentSrc) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="إغلاق"
        className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white"
      >
        <X className="h-6 w-6" />
      </button>
      <img
        src={currentSrc}
        onError={() => {
          if (fallbackSrc && currentSrc !== fallbackSrc) setCurrentSrc(fallbackSrc);
        }}
        alt={alt}
        referrerPolicy="no-referrer"
        onClick={(event) => event.stopPropagation()}
        className="max-h-[88vh] w-auto max-w-[94vw] rounded-2xl object-contain shadow-card"
      />
    </div>
  );
}
