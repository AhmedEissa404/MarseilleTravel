/**
 * Login gate configuration.
 *
 * IMPORTANT: this is a client-side gate, not real authentication. Anything the
 * browser can check, a visitor can read. The credentials below are only a door
 * handle: the data itself is protected (or not) by Supabase row level security,
 * which is the real fix and is tracked separately.
 *
 * Resolution order, so the credentials never have to live in the source:
 *   1. `window.__MARSILIA_AUTH__` from /config.js, which is served next to the
 *      app and can be replaced on the host without rebuilding the bundle.
 *   2. `VITE_ADMIN_USERNAME` / `VITE_ADMIN_PASSWORD` / `VITE_MANAGER_PIN` build
 *      env vars, for hosts that inject env at build time.
 *   3. The original values, so an existing deployment cannot lock the owner out
 *      while he has not set either of the above yet.
 */

export interface RuntimeAuthConfig {
  adminUsername?: string;
  adminPassword?: string;
  managerPin?: string;
}

declare global {
  interface Window {
    __MARSILIA_AUTH__?: RuntimeAuthConfig;
  }
}

const LEGACY_FALLBACK: Required<RuntimeAuthConfig> = {
  adminUsername: 'admin',
  adminPassword: 'ivx-9856',
  managerPin: '9856',
};

function readEnv(name: string): string {
  const env = (import.meta as any).env || {};
  const value = env[name];
  return typeof value === 'string' ? value.trim() : '';
}

export function getAuthConfig(): Required<RuntimeAuthConfig> {
  const runtime =
    (typeof window !== 'undefined' && window.__MARSILIA_AUTH__) || ({} as RuntimeAuthConfig);

  return {
    adminUsername: (runtime.adminUsername || '').trim() || readEnv('VITE_ADMIN_USERNAME') || LEGACY_FALLBACK.adminUsername,
    adminPassword: (runtime.adminPassword || '').trim() || readEnv('VITE_ADMIN_PASSWORD') || LEGACY_FALLBACK.adminPassword,
    managerPin: (runtime.managerPin || '').trim() || readEnv('VITE_MANAGER_PIN') || LEGACY_FALLBACK.managerPin,
  };
}

/** True when the deployment has not overridden the built-in credentials yet. */
export function isUsingBuiltInCredentials(): boolean {
  const config = getAuthConfig();
  return (
    config.adminUsername === LEGACY_FALLBACK.adminUsername &&
    config.adminPassword === LEGACY_FALLBACK.adminPassword &&
    config.managerPin === LEGACY_FALLBACK.managerPin
  );
}

export type LoginRole = 'admin' | 'manager';

/** Returns the role the credentials grant, or null. */
export function verifyLoginCredentials(username: string, password: string): LoginRole | null {
  const config = getAuthConfig();
  const user = username.trim().toLowerCase();
  const pass = password.trim();

  if (user === config.adminUsername.toLowerCase() && pass === config.adminPassword) {
    return 'admin';
  }
  if (pass === config.managerPin || (user === 'manager' && pass === config.managerPin)) {
    return 'manager';
  }
  return null;
}

/** Manager (read-only) PIN check used by the eye-icon entry. */
export function verifyManagerPin(pin: string): boolean {
  const config = getAuthConfig();
  return pin.trim() !== '' && pin.trim() === config.managerPin;
}
