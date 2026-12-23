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
import {
  flushWriteQueue,
  getSupabase,
  isSupabaseConfigured,
  setWriteQueueOwner,
} from '../services/supabase';
import { purgeDeviceOperationalData } from '../services/deviceData';
import { purgeLocalMemoryCaches } from '../services/database';
import { deleteAllAutoBackups } from '../services/autoBackup';
import { arabicUserError } from '../services/notify';
import {
  ALL_SECTION_IDS,
  clearAccessCache,
  loadMyAccess,
  normalizeEmail,
  OWNER_EMAIL,
  requestUserAccess,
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

export type AccessStatus = 'loading' | 'signedOut' | 'ready' | 'denied' | 'pending' | 'rejected' | 'local' | 'configError';

export interface AccessContextValue {
  status: AccessStatus;
  email: string | null;
  displayName: string | null;
  username: string | null;
  isAdmin: boolean;
  isManager: boolean;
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

/** Email from the session already stored on this device, without any network. */
function storedSessionEmail(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
      const parsed = JSON.parse(localStorage.getItem(key) || 'null');
      const email = parsed?.user?.email || parsed?.currentSession?.user?.email;
      if (typeof email === 'string' && email) return email;
    }
  } catch {
    /* storage unavailable */
  }
  return null;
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

  // The last identity this device was opened for, so a different person
  // signing in on the same device starts from a clean device.
  const lastEmailRef = useRef<string | null>(null);

  /**
   * Removes this device's operational data, permission memory, write queue,
   * drafts, Google leftovers and daily safety copies. The custom Supabase
   * connection itself stays, because the next sign-in needs it to reach the
   * database at all.
   */
  const purgeDevice = useCallback(async () => {
    clearAccessCache();
    purgeDeviceOperationalData();
    purgeLocalMemoryCaches();
    // IndexedDB can hang on some phones; purging must never block entry.
    await Promise.race([
      deleteAllAutoBackups().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('marsilia_data_changed', { detail: { action: 'purge' } }));
    }
  }, []);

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
        if (lastEmailRef.current) {
          // Signed out (here or in another tab): nothing operational stays.
          lastEmailRef.current = null;
          setWriteQueueOwner(null);
          await purgeDevice();
        }
        setStatus('signedOut');
        setEmail(null);
        setRow(null);
        setMessage('');
        return;
      }

      const target = normalizeEmail(sessionEmail);
      let previousIdentity = lastEmailRef.current;
      if (!previousIdentity) {
        try {
          previousIdentity = localStorage.getItem('marsilia_last_identity');
        } catch {
          previousIdentity = null;
        }
      }
      if (previousIdentity && previousIdentity !== target) {
        // A different person on this device: the previous person's data,
        // permission memory and queued writes go before anything opens.
        await purgeDevice();
      }
      lastEmailRef.current = target;
      try {
        localStorage.setItem('marsilia_last_identity', target);
      } catch {
        /* the in-memory ref still covers this tab */
      }
      setWriteQueueOwner(target);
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

      if (result.reason === 'no-row' && target.endsWith('@supervisor.marseilletravel.local')) {
        // Fresh username account from the main sign-up: file its pending
        // request (no screens until the owner grants them + code entry).
        const requested = await Promise.race([
          requestUserAccess('user'),
          new Promise<Awaited<ReturnType<typeof requestUserAccess>>>((resolve) =>
            setTimeout(() => resolve({ ok: false, status: null, message: 'السحابة ما ردّتش. اتأكد من النت وحاول تاني.' }), 10000)
          ),
        ]);
        if (token !== readToken.current) return;
        if (requested.ok) {
          const again = await loadMyAccess(target);
          if (token !== readToken.current) return;
          if (again.ok) {
            applyRow(target, again.row, again.source);
            return;
          }
          if (again.reason === 'pending' || again.reason === 'rejected') {
            setWriteQueueOwner(null);
            await purgeDevice();
            lastEmailRef.current = target;
            setEmail(target);
            setRow(again.row || null);
            setStatus(again.reason);
            setMessage(again.message);
            return;
          }
        } else {
          setEmail(target);
          setRow(null);
          setStatus('denied');
          setMessage(requested.message);
          return;
        }
      }

      if (result.reason === 'pending' || result.reason === 'rejected') {
        setWriteQueueOwner(null);
        await purgeDevice();
        lastEmailRef.current = target;
        setEmail(target);
        setRow(result.row || null);
        setStatus(result.reason);
        setMessage(result.message);
        return;
      }

      if (result.reason === 'inactive' || result.reason === 'no-row') {
        // This account may not open the system: leave no operational data
        // behind for it. A network failure ('offline'/'error') does not
        // purge, so a flaky connection cannot wipe a working device.
        setWriteQueueOwner(null);
        await purgeDevice();
        lastEmailRef.current = target;
      }
      setEmail(target);
      setRow(null);
      setStatus('denied');
      setMessage(result.message);
    },
    [applyRow, purgeDevice]
  );

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      // No valid cloud connection. In a production build this is a closed
      // configuration error, never a silent local-admin mode over whatever
      // data is on the device. Local mode exists only in the dev server,
      // where there is no deployed site to protect. A legitimately
      // configured deployment (host env vars, or a valid custom connection
      // saved by an admin) never reaches this branch.
      const isDev = Boolean((import.meta as any).env?.DEV);
      setStatus(isDev ? 'local' : 'configError');
      setEmail(null);
      setRow(null);
      return;
    }

    const client = getSupabase();
    if (!client) {
      const isDev = Boolean((import.meta as any).env?.DEV);
      setStatus(isDev ? 'local' : 'configError');
      return;
    }

    let alive = true;

    // getSession can hang while refreshing a token on a weak connection,
    // leaving the loader up for ever. After 8 seconds fall back to the
    // session stored on this device (permissions then come from the device
    // cache / owner fallback if the cloud is still unreachable).
    Promise.race([
      client.auth.getSession(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('getSession timeout')), 8000)),
    ])
      .then(({ data }) => {
        if (!alive) return;
        void resolveSession(data.session?.user?.email ?? null);
      })
      .catch(() => {
        if (alive) void resolveSession(storedSessionEmail());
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

  const isManager = status === 'ready' && row?.role === 'manager';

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
        return { ok: false, message: arabicUserError(error, 'تعذر حفظ كلمة المرور. حاول تاني.') };
      }
      setMustSetPassword(false);
      clearHash();
      return { ok: true, message: 'تم حفظ كلمة المرور.' };
    } catch (err: any) {
      return { ok: false, message: arabicUserError(err, 'تعذر حفظ كلمة المرور. حاول تاني.') };
    }
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabase();
    // Give queued writes one bounded chance to land under their owner
    // before the device is purged; whatever cannot land does not stay
    // behind for the next person.
    try {
      await Promise.race([
        flushWriteQueue(),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    } catch {
      /* the purge below still happens */
    }
    lastEmailRef.current = null;
    setWriteQueueOwner(null);
    await purgeDevice();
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
  }, [purgeDevice]);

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
      username: row?.username || null,
      isAdmin,
      isManager,
      sections,
      can,
      message,
      fromDevice,
      mustSetPassword,
      setPassword,
      signOut,
      refresh,
    }),
    [status, email, row, isAdmin, isManager, sections, can, message, fromDevice, mustSetPassword, setPassword, signOut, refresh]
  );

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}

export function useAccess(): AccessContextValue {
  const ctx = useContext(AccessContext);
  if (!ctx) throw new Error('useAccess must be used inside AccessProvider');
  return ctx;
}
