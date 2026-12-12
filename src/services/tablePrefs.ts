/**
 * How this person likes their tables: rows per page and row density.
 *
 * One preference per signed-in identity, kept on this device only. The key
 * starts with `marsilia_`, so the sign-out purge in deviceData.ts removes it
 * with everything else operational — the next person on this device starts
 * from the defaults, never from someone else's choices.
 */

export type TablePageSize = 50 | 100;
export type TableDensity = 'comfortable' | 'compact';

export interface TablePrefs {
  pageSize: TablePageSize;
  density: TableDensity;
}

export const DEFAULT_TABLE_PREFS: TablePrefs = { pageSize: 50, density: 'comfortable' };

/** Fired on window whenever the prefs change, so every table on screen agrees. */
export const TABLE_PREFS_EVENT = 'marsilia:table-prefs';

const IDENTITY_KEY = 'marsilia_last_identity';
const PREFS_PREFIX = 'marsilia_table_prefs:';

/** The slice of Storage this module needs, so tests can pass a plain fake. */
export interface TablePrefsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStorage(): TablePrefsStorage | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

/** Same normalization AccessContext applies before storing the identity. */
export function normalizeTablePrefsIdentity(identity: string | null | undefined): string {
  const normalized = (identity || '').trim().toLowerCase();
  return normalized || 'local';
}

export function tablePrefsKey(identity: string | null | undefined): string {
  return `${PREFS_PREFIX}${normalizeTablePrefsIdentity(identity)}`;
}

/**
 * Anything that is not exactly a known page size / density falls back to the
 * default for that field, so a hand-edited or half-written value can never
 * break a table.
 */
export function parseTablePrefs(raw: string | null | undefined): TablePrefs {
  if (!raw) return { ...DEFAULT_TABLE_PREFS };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_TABLE_PREFS };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...DEFAULT_TABLE_PREFS };
  }
  const record = parsed as Record<string, unknown>;
  return {
    pageSize: record.pageSize === 100 ? 100 : 50,
    density: record.density === 'compact' ? 'compact' : 'comfortable',
  };
}

function currentIdentity(storage: TablePrefsStorage): string {
  try {
    return normalizeTablePrefsIdentity(storage.getItem(IDENTITY_KEY));
  } catch {
    return 'local';
  }
}

export function readTablePrefs(storage: TablePrefsStorage | undefined = browserStorage()): TablePrefs {
  if (!storage) return { ...DEFAULT_TABLE_PREFS };
  try {
    return parseTablePrefs(storage.getItem(tablePrefsKey(currentIdentity(storage))));
  } catch {
    return { ...DEFAULT_TABLE_PREFS };
  }
}

/** Whether this identity ever saved a preference (vs. running on defaults). */
export function hasTablePrefs(storage: TablePrefsStorage | undefined = browserStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(tablePrefsKey(currentIdentity(storage))) !== null;
  } catch {
    return false;
  }
}

/** Merges a partial change over what is stored, persists it, and returns the result. */
export function writeTablePrefs(
  patch: Partial<TablePrefs>,
  storage: TablePrefsStorage | undefined = browserStorage()
): TablePrefs {
  const next: TablePrefs = { ...readTablePrefs(storage), ...patch };
  // Re-validate through the parser so only known values ever reach storage.
  const validated = parseTablePrefs(JSON.stringify(next));
  if (storage) {
    try {
      storage.setItem(tablePrefsKey(currentIdentity(storage)), JSON.stringify(validated));
    } catch {
      /* storage refused (private mode / full): the choice still applies on screen */
    }
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(TABLE_PREFS_EVENT, { detail: validated }));
  }
  return validated;
}

/** Reflects the density on <html> so the compact CSS rules can take effect. */
export function applyTableDensity(density: TableDensity): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.density = density;
}
