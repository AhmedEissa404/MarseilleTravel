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

/** Issue a first card, or reissue: the previous token is revoked atomically. */
export async function issueStudentCard(subscriptionId: string): Promise<StudentCard> {
  const client = requireClient();
  const { data, error } = await client.rpc('issue_student_card', {
    p_subscription_id: subscriptionId,
    p_token: generateCardToken(),
  });
  if (error || !data) throw cardError(error);
  return data as StudentCard;
}

export async function revokeStudentCard(subscriptionId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('revoke_student_card', {
    p_subscription_id: subscriptionId,
  });
  if (error) throw cardError(error);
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

/** This supervisor's scans today (Africa/Cairo), newest first. */
export async function getSupervisorRecentScans(): Promise<SupervisorRecentScan[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('supervisor_recent_card_scans');
  if (error) throw cardError(error);
  const rows = Array.isArray(data) ? data : [];
  return rows.map((row: any) => ({
    studentName: String(row?.student_name || ''),
    result: String(row?.result || ''),
    duplicateWarning: row?.duplicate_warning === true,
    scannedAt: String(row?.scanned_at || ''),
    serial: Number(row?.serial) > 0 ? Number(row.serial) : null,
  }));
}
