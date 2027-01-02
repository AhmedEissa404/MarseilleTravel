const GOOGLE_DRIVE_FILE_ID = /^[A-Za-z0-9_-]+$/;

function googleDriveFileId(url: URL): string {
  const host = url.hostname.toLowerCase();
  const isDriveHost =
    host === 'drive.google.com' ||
    host === 'docs.google.com' ||
    host === 'drive.usercontent.google.com' ||
    host === 'lh3.googleusercontent.com';

  if (!isDriveHost) return '';

  const pathMatch = url.pathname.match(/\/(?:file\/)?d\/([^/]+)/);
  const candidate = (pathMatch?.[1] || url.searchParams.get('id') || '').split('=')[0];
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
  return studentPhotoUrlCandidates(value)[0] ?? '';
}

/**
 * Ordered displayable URLs to try for a student photo. Drive's thumbnail
 * endpoint sometimes answers with a login/HTML redirect instead of image
 * bytes (private file, signed-out browser), which renders as a broken-image
 * icon and does not always fire a reliable error. Trying the other public
 * Drive image endpoints in turn covers files shared in different ways; the
 * avatar advances through this list on error or empty load and finally
 * falls back to initials, so a broken icon is never shown.
 */
export function studentPhotoUrlCandidates(value: string | null | undefined): string[] {
  return studentPhotoCandidatesAtSize(value, 256);
}

/** Larger candidates for the tap-to-zoom view on the scan/verify result. */
export function studentPhotoLargeUrlCandidates(value: string | null | undefined): string[] {
  return studentPhotoCandidatesAtSize(value, 1024);
}

function studentPhotoCandidatesAtSize(value: string | null | undefined, size: number): string[] {
  // A form-response cell can carry more than one upload link; the first
  // URL is the photo, the rest would make the whole value unparseable.
  const raw = String(value ?? '').trim();
  const url = raw.match(/https?:\/\/[^\s,;]+/i)?.[0]?.replace(/[)\].]+$/, '') || raw;
  if (!url) return [];
  if (/^(?:data:image\/|blob:)/i.test(url)) return [url];

  try {
    const parsed = new URL(url);
    const fileId = googleDriveFileId(parsed);
    if (fileId) {
      const id = encodeURIComponent(fileId);
      return [
        // Same-origin proxy first: direct Drive endpoints depend on the
        // viewer's Google session and sharing state, so a supervisor (or a
        // signed-out verify visitor) can get a login page instead of the
        // photo. The proxy fetches the link-shared image server-side.
        `/api/drive-photo?id=${id}&sz=w${size}`,
        `https://lh3.googleusercontent.com/d/${id}=w${size}`,
        `https://drive.google.com/thumbnail?id=${id}&sz=w${size}`,
        `https://drive.google.com/uc?export=view&id=${id}`,
      ];
    }
  } catch {
    return [url];
  }

  return [url];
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

/**
 * Workbook-imported subscriptions carry no photo_url: the personal photos
 * live on the فورم الاشتراك responses (form_registrations). To show the photo
 * beside the name in the subscriptions tab too, match a subscription to its
 * form response by linked id first, then normalized phone, then exact
 * normalized name. Ambiguous keys (same phone/name, different photos) are
 * dropped so a wrong student's photo is never shown.
 */
export interface FormPhotoRow {
  student_name?: string | null;
  phone?: string | null;
  photo_url?: string | null;
  matched_subscription_id?: string | null;
}

export interface FormPhotoIndex {
  bySubscriptionId: Map<string, string>;
  byPhone: Map<string, string>;
  byName: Map<string, string>;
}

/** ٠١٢٣ / ۰۱۲۳ digits, +20 / 0020 prefixes -> local 0xxxxxxxxxx form. */
export function normalizePhoneForPhotoMatch(value: string | null | undefined): string {
  const latin = String(value ?? '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  let digits = latin.replace(/\D/g, '');
  if (digits.startsWith('0020')) digits = digits.slice(4);
  else if (digits.startsWith('20') && digits.length === 12) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith('1')) digits = `0${digits}`;
  return digits;
}

export function normalizeNameForPhotoMatch(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/ـ/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function addUnambiguous(map: Map<string, string>, key: string, photo: string) {
  if (!key || !photo) return;
  const existing = map.get(key);
  if (existing === undefined) map.set(key, photo);
  else if (existing !== photo) map.set(key, '');
}

export function buildFormPhotoIndex(rows: FormPhotoRow[]): FormPhotoIndex {
  const index: FormPhotoIndex = {
    bySubscriptionId: new Map(),
    byPhone: new Map(),
    byName: new Map(),
  };
  for (const row of rows || []) {
    const photo = String(row.photo_url ?? '').trim();
    if (!photo) continue;
    if (row.matched_subscription_id) {
      addUnambiguous(index.bySubscriptionId, String(row.matched_subscription_id), photo);
    }
    addUnambiguous(index.byPhone, normalizePhoneForPhotoMatch(row.phone), photo);
    addUnambiguous(index.byName, normalizeNameForPhotoMatch(row.student_name), photo);
  }
  return index;
}

export function resolveSubscriptionPhotoUrl(
  subscription: {
    id?: string | null;
    phone?: string | null;
    studentName?: string | null;
    photoUrl?: string | null;
  },
  index: FormPhotoIndex,
): string {
  const own = String(subscription.photoUrl ?? '').trim();
  if (own) return own;
  if (subscription.id) {
    const linked = index.bySubscriptionId.get(String(subscription.id));
    if (linked) return linked;
  }
  const byPhone = index.byPhone.get(normalizePhoneForPhotoMatch(subscription.phone));
  if (byPhone) return byPhone;
  return index.byName.get(normalizeNameForPhotoMatch(subscription.studentName)) || '';
}
