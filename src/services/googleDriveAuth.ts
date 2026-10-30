/**
 * Google Drive Authentication (Pure Google Identity Services - No Firebase)
 * Directly requests an access token with drive.file scope from Google.
 */

export interface GoogleDriveUser {
  id: string;
  email: string;
  name: string;
  displayName?: string;
  picture?: string;
}

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

export function getGoogleClientId(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const custom = localStorage.getItem('marsilia_google_client_id');
      if (custom && custom.trim()) return custom.trim();
    }
  } catch {}
  return (
    import.meta.env.VITE_GOOGLE_CLIENT_ID ||
    '585384484959-ektvdn4cod047kcaf9cm0ffjrftt3tc4.apps.googleusercontent.com'
  );
}

// Default Google OAuth Client ID for Marseille Travel
export const GOOGLE_CLIENT_ID = getGoogleClientId();

let cachedAccessToken: string | null = null;
let cachedUser: GoogleDriveUser | null = null;

/**
 * Loads the official Google Identity Services script if not present
 */
export function loadGoogleScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') return resolve();
    if ((window as any).google?.accounts?.oauth2) {
      return resolve();
    }

    const existing = document.getElementById('google-gsi-client');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Identity Services')));
      return;
    }

    const script = document.createElement('script');
    script.id = 'google-gsi-client';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('فشل تحميل مكتبة تسجيل الدخول من Google'));
    document.head.appendChild(script);
  });
}

/**
 * Initialize auth listener or restore session if exists
 */
export function initAuth(
  onAuthSuccess?: (user: GoogleDriveUser, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  try {
    loadGoogleScript().catch(() => {});

    // Try restoring in-session credentials
    const savedUser = sessionStorage.getItem('marsilia_gdrive_user');
    const savedToken = sessionStorage.getItem('marsilia_gdrive_token');
    if (savedUser && savedToken) {
      cachedUser = JSON.parse(savedUser);
      cachedAccessToken = savedToken;
      if (onAuthSuccess && cachedUser) {
        onAuthSuccess(cachedUser, savedToken);
      }
    } else if (onAuthFailure) {
      onAuthFailure();
    }
  } catch {
    if (onAuthFailure) onAuthFailure();
  }

  return () => {};
}

/**
 * Google Sign In using pure Google Identity Services token client
 */
export async function googleSignIn(): Promise<{ user: GoogleDriveUser; accessToken: string } | null> {
  await loadGoogleScript();

  if (!(window as any).google?.accounts?.oauth2) {
    throw new Error('خدمة Google Identity Services غير متوفرة حالياً، يرجى إعادة المحاولة.');
  }

  return new Promise((resolve, reject) => {
    try {
      const client = (window as any).google.accounts.oauth2.initTokenClient({
        client_id: getGoogleClientId(),
        scope: DRIVE_SCOPES,
        callback: async (response: any) => {
          if (response.error) {
            console.error('Google OAuth Token error:', response);
            return reject(new Error(response.error_description || response.error || 'فشل الحصول على تصريح Google'));
          }

          const accessToken = response.access_token;
          cachedAccessToken = accessToken;

          try {
            // Fetch user profile info
            const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${accessToken}` },
            });

            let user: GoogleDriveUser;
            if (userRes.ok) {
              const data = await userRes.json();
              user = {
                id: data.sub || 'google_user',
                email: data.email || 'marseilletravel.a@gmail.com',
                name: data.name || 'Marseille Travel',
                displayName: data.name || 'Marseille Travel',
                picture: data.picture,
              };
            } else {
              user = {
                id: 'google_user',
                email: 'marseilletravel.a@gmail.com',
                name: 'Marseille Travel Admin',
                displayName: 'Marseille Travel Admin',
              };
            }

            cachedUser = user;
            try {
              sessionStorage.setItem('marsilia_gdrive_user', JSON.stringify(user));
              sessionStorage.setItem('marsilia_gdrive_token', accessToken);
            } catch {}

            resolve({ user, accessToken });
          } catch (profileErr) {
            console.warn('Could not fetch user profile:', profileErr);
            const fallbackUser: GoogleDriveUser = {
              id: 'google_user',
              email: 'marseilletravel.a@gmail.com',
              name: 'Marseille Travel Admin',
            };
            cachedUser = fallbackUser;
            resolve({ user: fallbackUser, accessToken });
          }
        },
      });

      client.requestAccessToken();
    } catch (err: any) {
      reject(new Error(err.message || 'حدث خطأ أثناء فتح نافذة تسجيل دخول Google'));
    }
  });
}

/**
 * Sign out of Google Drive session
 */
export async function googleLogout(): Promise<void> {
  if (cachedAccessToken && (window as any).google?.accounts?.oauth2?.revoke) {
    try {
      (window as any).google.accounts.oauth2.revoke(cachedAccessToken, () => {});
    } catch {
      // ignore
    }
  }
  cachedAccessToken = null;
  cachedUser = null;
  try {
    sessionStorage.removeItem('marsilia_gdrive_user');
    sessionStorage.removeItem('marsilia_gdrive_token');
  } catch {}
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}
