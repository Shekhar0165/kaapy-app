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
import { Platform } from 'react-native';

import { i18n } from '../i18n';
import { getPushToken, signOutFirebase, subscribeTokenRefresh } from '../services/firebase';
import { signOutGoogle } from '../services/googleAuth';
import {
  fetchNotifications,
  onCustomerSessionExpired,
  registerDevice,
  restoreCustomerSession,
  loginCustomer,
  signInWithGoogleToken,
  verifyCustomerEmail,
  signOutCustomer,
} from './api';

type Status = 'loading' | 'authenticated' | 'unauthenticated';

type CustomerSessionValue = {
  status: Status;
  /** Signs in with Continue with Google's ID token. */
  signInWithGoogle: (googleIdToken: string) => Promise<void>;
  /** Logs in with email and password. */
  logInWithPassword: (email: string, password: string) => Promise<void>;
  /** Confirms an email + password sign-up with the emailed code; the account is then signed in. */
  verifySignup: (email: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Unread in-app notifications (the Updates tab badge). */
  unreadCount: number;
  setUnreadCount: (count: number) => void;
  refreshUnread: () => Promise<void>;
  /** Bumped whenever a khata may have changed (a push arrived): screens reload. */
  dataVersion: number;
  markDataChanged: () => void;
};

const CustomerSessionContext = createContext<CustomerSessionValue | undefined>(undefined);

/** The customer's session. Separate from the shop's AuthProvider; at most one is signed in. */
export function CustomerSessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [unreadCount, setUnreadCount] = useState(0);
  const [dataVersion, setDataVersion] = useState(0);
  const pushToken = useRef<string | null>(null);

  useEffect(() => {
    restoreCustomerSession()
      .then((ok) => setStatus(ok ? 'authenticated' : 'unauthenticated'))
      .catch(() => setStatus('unauthenticated'));
  }, []);

  useEffect(() => onCustomerSessionExpired(() => setStatus('unauthenticated')), []);

  // Signed in: register this phone for push notifications (and again whenever the token changes).
  useEffect(() => {
    if (status !== 'authenticated') return undefined;
    let active = true;
    const platform = Platform.OS === 'ios' ? 'ios' : 'android';
    const save = (token: string) => {
      pushToken.current = token;
      registerDevice(token, platform).catch(() => undefined);
    };
    getPushToken().then((token) => {
      if (active && token) save(token);
    });
    const unsubscribe = subscribeTokenRefresh(save);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [status]);

  const refreshUnread = useCallback(async () => {
    try {
      const page = await fetchNotifications();
      setUnreadCount(page.unreadCount);
    } catch {
      // Keep the last count.
    }
  }, []);

  useEffect(() => {
    if (status === 'authenticated') refreshUnread();
    else setUnreadCount(0);
  }, [status, refreshUnread]);

  const signInWithGoogle = useCallback(async (googleIdToken: string) => {
    await signInWithGoogleToken(googleIdToken, i18n.language);
    setStatus('authenticated');
  }, []);

  const logInWithPassword = useCallback(async (email: string, password: string) => {
    await loginCustomer(email, password);
    setStatus('authenticated');
  }, []);

  const verifySignup = useCallback(async (email: string, code: string) => {
    await verifyCustomerEmail(email, code);
    setStatus('authenticated');
  }, []);

  const signOut = useCallback(async () => {
    try {
      await signOutCustomer(pushToken.current);
    } finally {
      pushToken.current = null;
      await signOutFirebase().catch(() => undefined);
      // So the next Continue with Google asks which account to use.
      await signOutGoogle().catch(() => undefined);
      setStatus('unauthenticated');
    }
  }, []);

  const markDataChanged = useCallback(() => setDataVersion((version) => version + 1), []);

  const value = useMemo(
    () => ({
      dataVersion,
      markDataChanged,
      refreshUnread,
      setUnreadCount,
      logInWithPassword,
      signInWithGoogle,
      signOut,
      status,
      unreadCount,
      verifySignup,
    }),
    [
      dataVersion,
      logInWithPassword,
      markDataChanged,
      refreshUnread,
      signInWithGoogle,
      signOut,
      status,
      unreadCount,
      verifySignup,
    ],
  );

  return <CustomerSessionContext.Provider value={value}>{children}</CustomerSessionContext.Provider>;
}

export function useCustomerSession(): CustomerSessionValue {
  const context = useContext(CustomerSessionContext);
  if (!context) throw new Error('useCustomerSession must be used inside CustomerSessionProvider');
  return context;
}
