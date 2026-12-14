/**
 * Stale-chunk recovery.
 *
 * Every section is a lazily loaded chunk. After a new deploy, a tab that is
 * still open holds the old chunk file names; opening a section for the first
 * time then asks the server for a file that no longer exists, the dynamic
 * import rejects, and — with no error boundary — React unmounted the whole
 * app into a white screen. Reloading fetched the new index and fixed it,
 * which is exactly what Ahmed had to do by hand.
 *
 * These helpers let the error boundary recognise that failure and reload
 * once by itself, with a sessionStorage timestamp guard so a genuinely
 * broken deploy cannot loop the page forever.
 */

export const CHUNK_RELOAD_KEY = 'marsilia_chunk_reload_at';

/** How long after an automatic reload another one is refused. */
export const CHUNK_RELOAD_WINDOW_MS = 2 * 60 * 1000;

const CHUNK_ERROR_PATTERNS = [
  /chunkloaderror/i,
  /loading chunk [\w-]+ failed/i,
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /unable to preload css/i,
  /failed to load module script/i,
];

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = error instanceof Error ? error.name : '';
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  const text = `${name} ${message}`;
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(text));
}

export interface ReloadGuardStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * True when an automatic reload is allowed: none happened inside the guard
 * window. A storage failure (private mode, quota) still allows the reload —
 * one reload is the behaviour that fixes the white screen — but the caller
 * then cannot prove it will not loop, so storage errors are treated as
 * "already reloaded" only when a value was read but unparsable.
 */
export function shouldAutoReloadForChunk(
  storage: ReloadGuardStorage | null,
  now: number = Date.now(),
  windowMs: number = CHUNK_RELOAD_WINDOW_MS
): boolean {
  if (!storage) return true;
  let raw: string | null;
  try {
    raw = storage.getItem(CHUNK_RELOAD_KEY);
  } catch {
    return true;
  }
  if (!raw) return true;
  const last = Number(raw);
  if (!Number.isFinite(last)) return false;
  return now - last >= windowMs;
}

export function markChunkReload(
  storage: ReloadGuardStorage | null,
  now: number = Date.now()
): void {
  try {
    storage?.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    /* the reload still happens; only the loop guard is lost */
  }
}

function sessionStorageOrNull(): ReloadGuardStorage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Reloads the page once for a stale-chunk failure. Returns true when a
 * reload was started; false when the guard refused (the caller then shows
 * its Arabic fallback with a manual reload button instead of looping).
 */
export function reloadOnceForChunkError(): boolean {
  const storage = sessionStorageOrNull();
  if (!shouldAutoReloadForChunk(storage)) return false;
  markChunkReload(storage);
  window.location.reload();
  return true;
}
