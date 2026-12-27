import { getSupabase, isSupabaseConfigured, isTableMissingError } from './supabase';
import { arabicUserError, logUserError } from './notify';
import {
  generateCardToken,
  mapCardVerification,
  type CardVerification,
  type StudentCard,
} from '../utils/studentCard';

/**
 * Student ID cards: owner-only issuance, public verification.
 *
 * Issuing/revoking goes through owner-checked RPCs so reissuing revokes the
 * old token in the same transaction that creates the new one — a copied old
 * card can never stay valid. Verification is the one public call: the RPC
 * returns only name/photo/university/term/status, never phone or amounts.
 */

export const STUDENT_CARD_MIGRATION_MESSAGE =
  'جداول الكارنيهات مش موجودة في قاعدة البيانات. شغّل ملف migration الكارنيهات الإضافي مرة واحدة في كويري جديدة (بعد نسخة احتياطية)، ومتشغّلش ملف السكيما الكامل.';

function cardError(error: any): Error {
  if (isTableMissingError(error)) return new Error(STUDENT_CARD_MIGRATION_MESSAGE);
  logUserError('student-cards', error);
  return new Error(arabicUserError(error, 'قاعدة البيانات رفضت عملية الكارنيه. حاول تاني.'));
}

function requireClient() {
  const client = getSupabase();
  if (!isSupabaseConfigured() || !client) {
    throw new Error('الكارنيهات بتتحفظ في السحابة بس، فمحتاج نت واتصال بقاعدة البيانات.');
  }
  return client;
}

/** Latest card per subscription (active or revoked), keyed by subscription id. */
export async function getStudentCards(): Promise<Map<string, StudentCard>> {
  const client = requireClient();
  const { data, error } = await client
    .from('student_cards')
    .select('*')
    .order('issued_at', { ascending: false });
  if (error) throw cardError(error);
  const latest = new Map<string, StudentCard>();
  for (const row of (data || []) as StudentCard[]) {
    if (!latest.has(row.subscription_id)) latest.set(row.subscription_id, row);
  }
  return latest;
}

/**
 * Mirror the card state onto id_card_delivered for the student's rows.
 * student_cards.status is the truth; the flag is kept in step so any
 * reader that cannot reach the card tables still agrees. Best effort:
 * the card operation itself already succeeded, so a mirror failure is
 * logged, never reported as if the card had not been issued/revoked.
 */
async function mirrorIdCardDelivered(
  client: ReturnType<typeof requireClient>,
  subscriptionIds: string[],
  delivered: boolean
): Promise<void> {
  const ids = [...new Set(subscriptionIds.filter(Boolean))];
  if (ids.length === 0) return;
  const { error } = await client
    .from('student_subscriptions')
    .update({ id_card_delivered: delivered })
    .in('id', ids);
  if (error) logUserError('student-cards-mirror', error);
}

/**
 * Issue a first card, or reissue: the previous token is revoked atomically.
 * `siblingSubscriptionIds` are the same student's duplicate ledger rows:
 * if one of them already holds the student's active card, issuing another
 * is refused — one active card per student, not per row.
 */
export async function issueStudentCard(
  subscriptionId: string,
  siblingSubscriptionIds: string[] = []
): Promise<StudentCard> {
  const client = requireClient();
  const siblings = [...new Set(siblingSubscriptionIds.filter((id) => id && id !== subscriptionId))];
  if (siblings.length > 0) {
    const { data: active, error: checkError } = await client
      .from('student_cards')
      .select('subscription_id')
      .in('subscription_id', siblings)
      .eq('status', 'active')
      .limit(1);
    if (checkError) throw cardError(checkError);
    if (active && active.length > 0) {
      throw new Error('الطالب عنده كارنيه ساري بالفعل.');
    }
  }
  // One retry on a statement timeout / serial-or-token collision: issuing
  // again revokes any card the first attempt managed to create, so the
  // retry can never leave two active cards (Ahmed, 2026-12-21, hit
  // «قاعدة البيانات رفضت عملية الكارنيه» on a student download).
  let data: any = null;
  let error: any = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await client.rpc('issue_student_card', {
      p_subscription_id: subscriptionId,
      p_token: generateCardToken(),
    });
    data = result.data;
    error = result.error;
    if (!error && data) break;
    const raw = `${error?.code || ''} ${error?.message || ''}`;
    if (!/57014|statement timeout|23505|duplicate key/i.test(raw)) break;
  }
  if (error || !data) throw cardError(error);
  await mirrorIdCardDelivered(client, [subscriptionId, ...siblings], true);
  return data as StudentCard;
}

export async function revokeStudentCard(
  subscriptionId: string,
  siblingSubscriptionIds: string[] = []
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('revoke_student_card', {
    p_subscription_id: subscriptionId,
  });
  if (error) throw cardError(error);
  await mirrorIdCardDelivered(client, [subscriptionId, ...siblingSubscriptionIds], false);
}

/**
 * Public verification for /verify/:token. Works signed out: the anon key
 * may execute only this RPC, and the RPC logs the scan + duplicate warning.
 */
export async function verifyStudentCard(token: string): Promise<CardVerification> {
  const client = requireClient();
  const { data, error } = await client.rpc('verify_student_card', { p_token: token });
  if (error) throw cardError(error);
  return mapCardVerification(data);
}

export interface SupervisorRecentScan {
  supervisorName: string;
  supervisorEmail: string;
  studentName: string;
  result: string;
  duplicateWarning: boolean;
  scannedAt: string;
  serial: number | null;
}

/**
 * Supervisor verification (/supervisor, signed in). The RPC re-checks the
 * supervisor permission in the database, accepts a token or the printed
 * short code, and logs the scan under the supervisor's email.
 */
export async function supervisorVerifyStudentCard(input: string): Promise<CardVerification> {
  const client = requireClient();
  const { data, error } = await client.rpc('supervisor_verify_student_card', {
    p_input: input,
  });
  if (error) throw cardError(error);
  return mapCardVerification(data);
}

/** Every supervisor's scans today (Africa/Cairo), newest first. */
export async function getSupervisorRecentScans(): Promise<SupervisorRecentScan[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('supervisor_recent_card_scans');
  if (error) throw cardError(error);
  const rows = Array.isArray(data) ? data : [];
  return rows.map((row: any) => ({
    supervisorName: String(row?.supervisor_name || ''),
    supervisorEmail: String(row?.supervisor_email || ''),
    studentName: String(row?.student_name || ''),
    result: String(row?.result || ''),
    duplicateWarning: row?.duplicate_warning === true,
    scannedAt: String(row?.scanned_at || ''),
    serial: Number(row?.serial) > 0 ? Number(row.serial) : null,
  }));
}

export interface SupervisorScanLogEntry {
  supervisorEmail: string;
  supervisorName: string;
  studentName: string;
  result: string;
  duplicateWarning: boolean;
  scannedAt: string;
  serial: number | null;
}

/** Owner/admin: every supervisor's scans on one Cairo day (YYYY-MM-DD). */
export async function getSupervisorScanLog(date: string): Promise<SupervisorScanLogEntry[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('supervisor_scan_log', { p_date: date });
  if (error) throw cardError(error);
  const rows = Array.isArray(data) ? data : [];
  return rows.map((row: any) => ({
    supervisorEmail: String(row?.supervisor_email || ''),
    supervisorName: String(row?.supervisor_name || ''),
    studentName: String(row?.student_name || ''),
    result: String(row?.result || ''),
    duplicateWarning: row?.duplicate_warning === true,
    scannedAt: String(row?.scanned_at || ''),
    serial: Number(row?.serial) > 0 ? Number(row.serial) : null,
  }));
}

/**
 * Deletes every supervisor scan row (Ahmed, 2026-12-21, as a space
 * precaution). The database function re-checks admin; returns rows deleted.
 */
export async function clearSupervisorScanLog(): Promise<number> {
  const client = requireClient();
  const { data, error } = await client.rpc('clear_supervisor_scan_log');
  if (error) {
    const raw = `${error.code || ''} ${error.message || ''}`;
    if (/PGRST202|Could not find the function|schema cache/i.test(raw)) {
      throw new Error('دالة حذف السجل مش موجودة في قاعدة البيانات. شغّل ملف تحديث حذف السجلات مرة واحدة في Supabase.');
    }
    throw cardError(error);
  }
  return Number(data) || 0;
}
