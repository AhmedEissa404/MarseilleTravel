const GOOGLE_DRIVE_FILE_ID = /^[A-Za-z0-9_-]+$/;

function googleDriveFileId(url: URL): string {
  const host = url.hostname.toLowerCase();
  const isDriveHost =
    host === 'drive.google.com' ||
    host === 'docs.google.com' ||
    host === 'drive.usercontent.google.com';

  if (!isDriveHost) return '';

  const pathMatch = url.pathname.match(/\/(?:file\/)?d\/([^/]+)/);
  const candidate = pathMatch?.[1] || url.searchParams.get('id') || '';
  const decoded = (() => {
    try {
      return decodeURIComponent(candidate);
    } catch {
      return candidate;
    }
  })();

  return GOOGLE_DRIVE_FILE_ID.test(decoded) ? decoded : '';
}

/**
 * Google Forms stores uploaded photos as Drive sharing-page URLs. Those URLs
 * return an HTML page, so putting one directly in an <img> renders as an
 * empty/broken circle. Convert them to Drive's thumbnail endpoint, which
 * returns image bytes suitable for an avatar. Other URLs (including data:
 * URLs from manual uploads) are already displayable and pass through.
 */
export function displayableStudentPhotoUrl(value: string | null | undefined): string {
  const url = String(value ?? '').trim();
  if (!url) return '';
  if (/^(?:data:image\/|blob:)/i.test(url)) return url;

  try {
    const parsed = new URL(url);
    const fileId = googleDriveFileId(parsed);
    if (fileId) {
      return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w256`;
    }
  } catch {
    return url;
  }

  return url;
}

/** Initials used instead of an empty circle when no photo can be shown. */
export function studentPhotoInitials(name: string | null | undefined): string {
  const words = String(name ?? '')
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);

  if (words.length === 0) return '؟';
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('');
}
