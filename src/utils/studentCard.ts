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
  /** Supervisor RPC only; the public /verify result never carries these. */
  phone: string;
  paymentDate: string;
  /** Supervisor RPC only: subscription price, paid and remaining. */
  subscriptionPrice: number;
  paidAmount: number;
  remainingAmount: number;
  idIssued: boolean;
  /** Registered in subscriptions (not withdrawn), regardless of ID issuance. */
  registered: boolean;
  supervisorEmail: string;
  termName: string;
  termYear: string;
  termActive: boolean;
  subscriptionStatus: CardSubscriptionStatus | '';
  serial: number | null;
  issuedAt: string;
  scannedAt: string;
  previousScanAt: string;
  /** Supervisor RPC only: who scanned this card earlier today (Cairo). */
  previousSupervisorName: string;
  previousSupervisorEmail: string;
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

/** Verification code printed on the card: MT + 6 digits, e.g. MT000042.
 * The digits are the card serial (unique identity), so every student has
 * a different code and existing cards keep theirs. */
export function cardShortCode(card: Pick<StudentCard, 'token' | 'serial'>): string {
  const serial = card.serial ? String(card.serial).padStart(6, '0') : '------';
  return `MT${serial}`;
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
 * URL (the QR), a raw token, or the printed code MT000042 (old printed
 * MT-0042-K7QX codes still work).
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
  const compact = raw.toUpperCase().replace(/[\s-]+/g, '');
  const code = compact.match(/^MT(\d{6})$/);
  if (code) return `MT${code[1]}`;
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
    phone: text(row.phone),
    paymentDate: text(row.payment_date).slice(0, 10),
    subscriptionPrice: Number(row.subscription_price) > 0 ? Number(row.subscription_price) : 0,
    paidAmount: Number(row.paid_amount) > 0 ? Number(row.paid_amount) : 0,
    remainingAmount: Number(row.remaining_amount) > 0 ? Number(row.remaining_amount) : 0,
    idIssued: bool(row.id_issued),
    // Ahmed, 2026-12-22: a student recorded in subscriptions (linked from
    // the form) is «الطالب مُسجل» even if his ID was never marked issued.
    // Existence follows the subscription, not the card flag. The fallback
    // keeps this working before the migration adds `registered`.
    registered: row.registered === undefined
      ? found && subscriptionStatus !== 'withdrawn' && subscriptionStatus !== ''
      : bool(row.registered),
    supervisorEmail: text(row.supervisor_email),
    termName: text(row.term_name),
    termYear: text(row.term_year),
    termActive: bool(row.term_active),
    subscriptionStatus,
    serial: Number.isFinite(serialNumber) && serialNumber > 0 ? serialNumber : null,
    issuedAt: text(row.issued_at),
    scannedAt: text(row.scanned_at),
    previousScanAt: text(row.previous_scan_at),
    previousSupervisorName: text(row.previous_supervisor_name),
    previousSupervisorEmail: text(row.previous_supervisor_email),
    scanCountToday: Number.isFinite(scanCount) && scanCount > 0 ? scanCount : 0,
    duplicateWarning: bool(row.duplicate_warning),
  };
}

export const CARD_SUBSCRIPTION_STATUS_LABEL: Record<CardSubscriptionStatus, string> = {
  settled: 'سدد بالكامل',
  remaining: 'عليه باقي',
  withdrawn: 'سحب الاشتراك',
};

/** Duplicate-scan rule shared by the RPC and the tests: same card, same Cairo day. */
export function isDuplicateScan(
  previousScanAt: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!previousScanAt) return false;
  const previous = new Date(previousScanAt).getTime();
  if (!Number.isFinite(previous)) return false;
  if (previous > now.getTime()) return false;
  const cairoDay = (date: Date) => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
  return cairoDay(new Date(previous)) === cairoDay(now);
}

/**
 * One student identity everywhere (dashboard, totals, collector summary,
 * remaining report, ID cards): cleaned name first — the workbook identifies
 * a student by name across collector sheets and phone is not filled on
 * every row — then phone, then student number, then the row id.
 */
export interface StudentIdentityFields {
  studentName?: string | null;
  student_name?: string | null;
  name?: string | null;
  phone?: string | null;
  studentNumber?: string | null;
  student_number?: string | null;
  id?: string | null;
  idCardDelivered?: boolean | null;
  id_card_delivered?: boolean | null;
  registration_status?: string | null;
}

export function normalizeStudentIdentityName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function studentIdentityKey(row: StudentIdentityFields): string {
  const name = normalizeStudentIdentityName(row.studentName ?? row.student_name ?? row.name ?? '');
  if (name) return `name:${name}`;
  let phone = String(row.phone ?? '').replace(/\D/g, '');
  if (phone.startsWith('20') && phone.length === 12) phone = `0${phone.slice(2)}`;
  if (phone) return `p:${phone}`;
  const number = String(row.studentNumber ?? row.student_number ?? '').trim();
  if (number) return `n:${number}`;
  return `id:${String(row.id ?? '')}`;
}

/** Every ledger row that is the same student as `row` (including itself). */
export function duplicateStudentRows<T extends StudentIdentityFields>(row: T, rows: T[]): T[] {
  const key = studentIdentityKey(row);
  return rows.filter((candidate) => studentIdentityKey(candidate) === key);
}

/**
 * The student's one active card, whichever duplicate row it was issued on.
 * Duplicate rows of one student must never each get their own active card.
 */
export function activeCardForStudent<T extends StudentIdentityFields>(
  row: T,
  rows: T[],
  cardsBySubscriptionId: Map<string, StudentCard>
): StudentCard | undefined {
  const own = row.id ? cardsBySubscriptionId.get(row.id) : undefined;
  if (own?.status === 'active') return own;
  for (const sibling of duplicateStudentRows(row, rows)) {
    if (!sibling.id || sibling.id === row.id) continue;
    const card = cardsBySubscriptionId.get(sibling.id);
    if (card?.status === 'active') return card;
  }
  return undefined;
}

/**
 * Single source of truth for «ID طلع»: the active card in student_cards when
 * the card tables are reachable; the mirrored id_card_delivered flag only
 * as a fallback while they are not. Checkbox, dashboard counts, Excel and
 * the edit form all read through here so they cannot disagree.
 */
export function isStudentCardIssued<T extends StudentIdentityFields>(
  row: T,
  rows: T[],
  cardsBySubscriptionId: Map<string, StudentCard>,
  cardsAvailable: boolean
): boolean {
  if (cardsAvailable) return !!activeCardForStudent(row, rows, cardsBySubscriptionId);
  return duplicateStudentRows(row, rows).some(
    (sibling) => !!(sibling.idCardDelivered ?? sibling.id_card_delivered)
  );
}

/**
 * Workbook import: students the sheet already marks «كارنيه طلع» must get a
 * real active card, otherwise the checkbox/dashboard (which read
 * student_cards) would show zero issued after import. One issue per student
 * identity, skipping students who already hold an active card and students
 * whose every row is withdrawn. Re-running the import completes any cards
 * a previous run missed without issuing duplicates.
 */
export function planImportedCardIssues<T extends StudentIdentityFields>(
  rows: T[],
  cardsBySubscriptionId: Map<string, StudentCard>
): { subscriptionId: string; siblingIds: string[] }[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    if (!row.id) continue;
    const key = studentIdentityKey(row);
    groups.set(key, [...(groups.get(key) || []), row]);
  }
  const plan: { subscriptionId: string; siblingIds: string[] }[] = [];
  for (const group of groups.values()) {
    const flagged = group.find((row) => !!(row.idCardDelivered ?? row.id_card_delivered));
    if (!flagged?.id) continue;
    if (group.every((row) => String(row.registration_status || '').includes('سحب'))) continue;
    if (group.some((row) => row.id && cardsBySubscriptionId.get(row.id)?.status === 'active')) continue;
    plan.push({
      subscriptionId: flagged.id,
      siblingIds: group.map((row) => row.id as string).filter((id) => id !== flagged.id),
    });
  }
  return plan;
}
