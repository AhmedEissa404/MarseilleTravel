import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { getSupabase, isSupabaseConfigured } from '../services/supabase';
import {
  ALL_SECTION_IDS,
  clearAccessCache,
  loadMyAccess,
  normalizeEmail,
  OWNER_EMAIL,
  sectionsForAccess,
  touchLastSeen,
  type AppUserRow,
  type LoadAccessResult,
} from '../services/accessControl';

/**
 * Who is signed in, and which screens they may open.
 *
 * One provider sits above the whole app so the sidebar, the home tiles, the
 * section guard and the admin screen all read the same answer. The answer comes
 * from Supabase (`app_users`), and the database enforces it independently.
 */

export type AccessStatus = 'loading' | 'signedOut' | 'ready' | 'denied' | 'local';

export interface AccessContextValue {
  status: AccessStatus;
  email: string | null;
  displayName: string | null;
  isAdmin: boolean;
  sections: Set<string>;
  can: (section: string) => boolean;
  /** Plain Arabic sentence explaining a refusal. */
  message: string;
  /** True when the permissions came from the device because the network was down. */
  fromDevice: boolean;
  /** True when the invite or reset link asked for a new password. */
  mustSetPassword: boolean;
  setPassword: (password: string) => Promise<{ ok: boolean; message: string }>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AccessContext = createContext<AccessContextValue | null>(null);

function readHashAuthType(): string {
  try {
    const hash = window.location.hash || '';
    if (!hash) return '';
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    return params.get('type') || '';
  } catch {
    return '';
  }
}

function clearHash(): void {
  try {
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  } catch {
    /* not important */
  }
}

export function AccessProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AccessStatus>('loading');
  const [email, setEmail] = useState<string | null>(null);
  const [row, setRow] = useState<AppUserRow | null>(null);
  const [message, setMessage] = useState('');
  const [fromDevice, setFromDevice] = useState(false);
  const [mustSetPassword, setMustSetPassword] = useState<boolean>(() => {
    const type = readHashAuthType();
    return type === 'invite' || type === 'recovery';
  });

  // Guards against an older, slower permission read overwriting a newer one.
  const readToken = useRef(0);

  const applyRow = useCallback((nextEmail: string, nextRow: AppUserRow | null, source: 'cloud' | 'device') => {
    setEmail(nextEmail);
    setRow(nextRow);
    setFromDevice(source === 'device');
    setMessage('');
    setStatus('ready');
    if (source === 'cloud') void touchLastSeen(nextEmail);
  }, []);

  const resolveSession = useCallback(
    async (sessionEmail: string | null) => {
      const token = ++readToken.current;

      if (!sessionEmail) {
        setStatus('signedOut');
        setEmail(null);
        setRow(null);
        setMessage('');
        return;
      }

      const target = normalizeEmail(sessionEmail);
      // A request that never comes back leaves the screen on «جاري التحميل…»
      // for ever, which looks like a frozen app. After 15 seconds we say so.
      const result: LoadAccessResult = await Promise.race([
        loadMyAccess(target),
        new Promise<LoadAccessResult>((resolve) =>
          setTimeout(
            () =>
              resolve({
                ok: false,
                reason: 'error',
                message:
                  'السحابة ما ردّتش في 15 ثانية. اتأكد من النت، ومن إن رابط المشروع والمفتاح في .env صح، وجرب تاني.',
              }),
            15000
          )
        ),
      ]);
      if (token !== readToken.current) return;

      if (result.ok) {
        applyRow(target, result.row, result.source);
        return;
      }

      setEmail(target);
      setRow(null);
      setStatus('denied');
      setMessage(result.message);
    },
    [applyRow]
  );

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      // No cloud project on this machine: the app runs on its own device data,
      // exactly as it always could. There is no remote data to protect here.
      setStatus('local');
      setEmail(null);
      setRow(null);
      return;
    }

    const client = getSupabase();
    if (!client) {
      setStatus('local');
      return;
    }

    let alive = true;

    client.auth
      .getSession()
      .then(({ data }) => {
        if (!alive) return;
        void resolveSession(data.session?.user?.email ?? null);
      })
      .catch(() => {
        if (alive) void resolveSession(null);
      });

    const { data: listener } = client.auth.onAuthStateChange((event, session) => {
      if (!alive) return;
      if (event === 'PASSWORD_RECOVERY') setMustSetPassword(true);
      // Deferred: the client must not be called again from inside this callback.
      setTimeout(() => {
        if (!alive) return;
        void resolveSession(session?.user?.email ?? null);
      }, 0);
    });

    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, [applyRow, resolveSession]);

  const sections = useMemo(() => {
    if (status === 'local') return new Set(['home', ...ALL_SECTION_IDS]);
    if (status !== 'ready') return new Set<string>(['home']);
    return sectionsForAccess(row);
  }, [row, status]);

  const isAdmin = useMemo(() => {
    if (status === 'local') return true;
    if (status !== 'ready') return false;
    return row?.role === 'admin' || (email ? normalizeEmail(email) === OWNER_EMAIL : false);
  }, [row, status, email]);

  const can = useCallback(
    (section: string) => {
      if (section === 'home') return status === 'ready' || status === 'local';
      return sections.has(section);
    },
    [sections, status]
  );

  const setPassword = useCallback(async (password: string) => {
    const client = getSupabase();
    if (!client) return { ok: false, message: 'المنظومة غير مربوطة بقاعدة البيانات.' };
    if (password.length < 8) return { ok: false, message: 'كلمة المرور لازم 8 حروف أو أرقام على الأقل.' };
    try {
      const { error } = await client.auth.updateUser({ password });
      if (error) {
        return { ok: false, message: error.message || 'تعذر حفظ كلمة المرور.' };
      }
      setMustSetPassword(false);
      clearHash();
      return { ok: true, message: 'تم حفظ كلمة المرور.' };
    } catch (err: any) {
      return { ok: false, message: err?.message || 'تعذر حفظ كلمة المرور.' };
    }
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabase();
    clearAccessCache();
    setRow(null);
    setEmail(null);
    setMessage('');
    setFromDevice(false);
    setStatus('signedOut');
    try {
      if (client) await client.auth.signOut();
    } catch (err) {
      console.warn('[Access] Sign out did not reach the server:', err);
    }
  }, []);

  const refresh = useCallback(async () => {
    const client = getSupabase();
    if (!client) return;
    try {
      const { data } = await client.auth.getSession();
      await resolveSession(data.session?.user?.email ?? null);
    } catch (err) {
      console.warn('[Access] Could not refresh permissions:', err);
    }
  }, [resolveSession]);

  const value = useMemo<AccessContextValue>(
    () => ({
      status,
      email,
      displayName: row?.display_name || null,
      isAdmin,
      sections,
      can,
      message,
      fromDevice,
      mustSetPassword,
      setPassword,
      signOut,
      refresh,
    }),
    [status, email, row, isAdmin, sections, can, message, fromDevice, mustSetPassword, setPassword, signOut, refresh]
  );

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}

export function useAccess(): AccessContextValue {
  const ctx = useContext(AccessContext);
  if (!ctx) throw new Error('useAccess must be used inside AccessProvider');
  return ctx;
}
