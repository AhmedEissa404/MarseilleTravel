/**
 * What may live on this device, and what may travel inside a backup file.
 *
 * Two rules are enforced here and nowhere else, so export, restore and
 * sign-out can never disagree:
 *
 * 1. A backup's `settings` bag is an allowlist. Connection settings, the
 *    permission memory, the write queue, Google tokens and auth leftovers
 *    never enter a backup, and a restore ignores them even if an old or
 *    hand-edited file contains them. Only prices and device-only operating
 *    settings travel, each validated before it is written back.
 * 2. Signing out (or a different person signing in on the same device)
 *    purges every `marsilia_*` key except the custom Supabase connection
 *    itself, which the next sign-in needs in order to reach the database.
 *    The connection holds the public anon/publishable key, never a secret:
 *    secret keys are rejected when the connection is saved.
 */

const PRICING_KEYS = [
  'marsilia_fuel_price',
  'marsilia_smoke_per_liter',
  'marsilia_oil_can_price',
  'marsilia_oil_price',
  'marsilia_oil_can_price_small',
  'marsilia_oil_small_price',
  'marsilia_oil_small_can_price',
];

/** Device-only operating settings whose value is a JSON document. */
const JSON_SETTINGS_KEYS = [
  'marsilia_student_dispatch_settings',
  'marsilia_external_rates_catalog',
  'marsilia_external_saved_weeks',
  'marsilia_fleet',
  'marsilia_fleet_default',
  'marsilia_fleet_primary',
  'marsilia_hotel_drivers',
];

/**
 * Device-only operating records kept under a dated/keyed prefix (student
 * dispatch sheets, student buses, hotel month/day overrides). The suffix is
 * restricted so a crafted key cannot smuggle an unrelated setting through.
 */
const JSON_SETTINGS_PREFIXES = [
  'marsilia_student_dispatch_',
  'marsilia_student_buses_',
  'marsilia_hotel_month_',
  'marsilia_hotel_day_',
];

const WATERMARK_KEY = 'marsilia_custom_watermark';

export const BACKUP_SETTINGS_ALLOWLIST: readonly string[] = [
  ...PRICING_KEYS,
  ...JSON_SETTINGS_KEYS,
  WATERMARK_KEY,
];

const MAX_JSON_SETTING_LENGTH = 1_000_000;
const MAX_WATERMARK_LENGTH = 3_000_000;

function isValidBackupSetting(key: string, value: unknown): value is string {
  if (typeof value !== 'string') return false;

  if (PRICING_KEYS.includes(key)) {
    const numeric = Number(value.trim());
    return value.trim() !== '' && Number.isFinite(numeric) && numeric >= 0;
  }

  if (key === WATERMARK_KEY) {
    if (value.length > MAX_WATERMARK_LENGTH) return false;
    return (
      /^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=\s]+$/i.test(value) ||
      /^\/[a-z0-9._/-]+$/i.test(value)
    );
  }

  const isJsonKey =
    JSON_SETTINGS_KEYS.includes(key) ||
    JSON_SETTINGS_PREFIXES.some(
      (prefix) => key.startsWith(prefix) && /^[a-z0-9_-]+$/i.test(key.slice(prefix.length))
    );
  if (!isJsonKey) return false;
  if (value.length > MAX_JSON_SETTING_LENGTH) return false;
  try {
    const parsed = JSON.parse(value);
    return parsed !== null && typeof parsed === 'object';
  } catch {
    return false;
  }
}

/**
 * The settings a backup may carry, from either direction: what export puts
 * in, and what restore is willing to write back. Everything else — custom
 * Supabase connection, permission cache, write queue, Google client/token,
 * auth keys, drafts, sync markers — is dropped.
 */
export function filterBackupSettings(
  settings: Record<string, unknown> | null | undefined
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!settings || typeof settings !== 'object') return out;
  for (const [key, value] of Object.entries(settings)) {
    if (isValidBackupSetting(key, value)) out[key] = value;
  }
  return out;
}

/** Keys that survive a sign-out purge: the database connection itself. */
export const DEVICE_PURGE_KEEP_KEYS: readonly string[] = [
  'marsilia_custom_supabase_url',
  'marsilia_custom_supabase_anon_key',
  // Whose device this last was, so a different person signing in after the
  // tab was closed still triggers a purge before anything opens.
  'marsilia_last_identity',
];

interface StorageLike {
  length: number;
  key(index: number): string | null;
  removeItem(key: string): void;
}

function purgeStorage(storage: StorageLike | undefined): string[] {
  const removed: string[] = [];
  if (!storage) return removed;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key) keys.push(key);
    }
    for (const key of keys) {
      if (!key.startsWith('marsilia_')) continue;
      if (DEVICE_PURGE_KEEP_KEYS.includes(key)) continue;
      try {
        storage.removeItem(key);
        removed.push(key);
      } catch {
        /* a key the browser refuses to drop is reported by its absence */
      }
    }
  } catch {
    /* storage unavailable (private mode): nothing to purge */
  }
  return removed;
}

/**
 * Removes operational data, permission memory, the write queue, drafts and
 * Google session leftovers from local/session storage. Returns the removed
 * keys so callers/tests can see exactly what went.
 */
export function purgeDeviceOperationalData(
  local?: StorageLike,
  session?: StorageLike
): string[] {
  const localStore =
    local ?? (typeof localStorage !== 'undefined' ? (localStorage as StorageLike) : undefined);
  const sessionStore =
    session ??
    (typeof sessionStorage !== 'undefined' ? (sessionStorage as StorageLike) : undefined);
  return [...purgeStorage(localStore), ...purgeStorage(sessionStore)];
}
