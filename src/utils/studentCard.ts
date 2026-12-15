/**
 * Student ID card tokens and verification-result mapping.
 *
 * A copied card is worthless on its own: the QR carries an unguessable
 * token, and scanning it asks the database who that token belongs to.
 * A photocopy of a friend's card therefore shows the friend's photo and
 * name, and reissuing a card revokes the old token for good.
 */

export type StudentCardStatus = 'active' | 'revoked';

export interface StudentCard {
  id: string;
  subscription_id: string;
  token: string;
  serial?: number | null;
  status: StudentCardStatus;
  issued_at?: string | null;
  revoked_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export type CardSubscriptionStatus = 'settled' | 'remaining' | 'withdrawn';

export interface CardVerification {
  found: boolean;
  valid: boolean;
  cardStatus: StudentCardStatus | 'invalid';
  studentName: string;
  photoUrl: string;
  university: string;
  subscriptionType: string;
  town: string;
  supervisorEmail: string;
  termName: string;
  termYear: string;
  termActive: boolean;
  subscriptionStatus: CardSubscriptionStatus | '';
  serial: number | null;
  issuedAt: string;
  scannedAt: string;
  previousScanAt: string;
  scanCountToday: number;
  duplicateWarning: boolean;
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export function isValidCardToken(value: unknown): boolean {
  return TOKEN_PATTERN.test(String(value ?? '').trim());
}

/** 32 random bytes, base64url — unguessable, URL-safe, no padding. */
export function generateCardToken(
  randomBytes: (length: number) => Uint8Array = (length) =>
    crypto.getRandomValues(new Uint8Array(length))
): string {
  const bytes = randomBytes(32);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Short human code printed on the card, e.g. MT-0042-K7QX. */
export function cardShortCode(card: Pick<StudentCard, 'token' | 'serial'>): string {
  const serial = card.serial ? String(card.serial).padStart(4, '0') : '----';
  const tail = String(card.token || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 4)
    .toUpperCase()
    .padEnd(4, 'X');
  return `MT-${serial}-${tail}`;
}

export function cardVerificationUrl(origin: string, token: string): string {
  const base = String(origin || '').replace(/\/+$/, '');
  return `${base}/verify/${encodeURIComponent(token)}`;
}

/** Token from a /verify/:token path, or '' when this is not a verify path. */
export function cardTokenFromPath(pathname: string): string {
  const match = String(pathname || '').match(/^\/verify\/([^/]+)\/?$/);
  if (!match) return '';
  try {
    const token = decodeURIComponent(match[1]).trim();
    return isValidCardToken(token) ? token : '';
  } catch {
    return '';
  }
}

export function isVerifyPath(pathname: string): boolean {
  return /^\/verify(\/|$)/.test(String(pathname || ''));
}

export function isSupervisorPath(pathname: string): boolean {
  return /^\/supervisor\/?$/.test(String(pathname || ''));
}

/**
 * What a supervisor scan/manual entry may contain: a full /verify/:token
 * URL (the QR), a raw token, or the printed short code MT-0042-K7QX.
 * Returns the normalized value for the supervisor RPC, or '' if unusable.
 */
export function parseScannedCardInput(input: unknown): string {
  const raw = String(input ?? '').trim();
  if (!raw) return '';
  const urlMatch = raw.match(/\/verify\/([^/?#\s]+)/);
  if (urlMatch) {
    try {
      const token = decodeURIComponent(urlMatch[1]).trim();
      return isValidCardToken(token) ? token : '';
    } catch { return ''; }
  }
  if (isValidCardToken(raw)) return raw;
  const short = raw.toUpperCase().replace(/\s+/g, '').match(/^MT-(\d{1,10})-([A-Z0-9]{4})$/);
  if (short) return `MT-${short[1].padStart(4, '0')}-${short[2]}`;
  return '';
}

const text = (value: unknown): string => String(value ?? '').trim();
const bool = (value: unknown): boolean => value === true || value === 'true';

/** Maps the verify_student_card RPC jsonb into a typed result. */
export function mapCardVerification(raw: unknown): CardVerification {
  const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const found = bool(row.found);
  const cardStatus: CardVerification['cardStatus'] =
    row.card_status === 'active'
      ? 'active'
      : row.card_status === 'revoked'
        ? 'revoked'
        : 'invalid';
  const subscriptionStatus: CardVerification['subscriptionStatus'] =
    row.subscription_status === 'settled' ||
    row.subscription_status === 'remaining' ||
    row.subscription_status === 'withdrawn'
      ? row.subscription_status
      : '';
  const serialNumber = Number(row.serial);
  const scanCount = Number(row.scan_count_today);
  return {
    found,
    valid: found && cardStatus === 'active' && bool(row.valid),
    cardStatus,
    studentName: text(row.student_name),
    photoUrl: text(row.photo_url),
    university: text(row.university),
    subscriptionType: text(row.subscription_type),
    town: text(row.town),
    supervisorEmail: text(row.supervisor_email),
    termName: text(row.term_name),
    termYear: text(row.term_year),
    termActive: bool(row.term_active),
    subscriptionStatus,
    serial: Number.isFinite(serialNumber) && serialNumber > 0 ? serialNumber : null,
    issuedAt: text(row.issued_at),
    scannedAt: text(row.scanned_at),
    previousScanAt: text(row.previous_scan_at),
    scanCountToday: Number.isFinite(scanCount) && scanCount > 0 ? scanCount : 0,
    duplicateWarning: bool(row.duplicate_warning),
  };
}

export const CARD_SUBSCRIPTION_STATUS_LABEL: Record<CardSubscriptionStatus, string> = {
  settled: 'سدد بالكامل',
  remaining: 'عليه باقي',
  withdrawn: 'سحب الاشتراك',
};

/** Duplicate-scan rule shared by the RPC and the tests: same card, < 12h. */
export function isDuplicateScan(
  previousScanAt: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!previousScanAt) return false;
  const previous = new Date(previousScanAt).getTime();
  if (!Number.isFinite(previous)) return false;
  const diff = now.getTime() - previous;
  return diff >= 0 && diff < 12 * 60 * 60 * 1000;
}
