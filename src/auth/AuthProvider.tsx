import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import {
  login as loginRequest,
  logout as logoutRequest,
  restoreSession,
  verifyGmail,
} from '../api/auth';
import { onSessionExpired } from '../api/sessionEvents';
import { loginWithGoogle } from '../services/api';
import { signOutGoogle } from '../services/googleAuth';
import { i18n } from '../i18n';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

type AuthContextValue = {
  status: AuthStatus;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: (idToken: string) => Promise<void>;
  /** Checks the sign-up code; on success the new shop is logged in. */
  verifySignup: (gmail: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  /**
   * The shop was created in this app session (email sign-up or first Google
   * sign-in), so the address step can't be skipped. Kept in memory only:
   * whether the step shows at all is decided from the shop's saved address.
   */
  isNewSignup: boolean;
  /** "Skip for now" was tapped on the address step during this session. */
  addressSkipped: boolean;
  skipAddress: () => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [isNewSignup, setIsNewSignup] = useState(false);
  const [addressSkipped, setAddressSkipped] = useState(false);

  function signedOut() {
    setIsNewSignup(false);
    setAddressSkipped(false);
    setStatus('unauthenticated');
  }

  useEffect(() => {
    restoreSession()
      .then(isAuthenticated => {
        setStatus(isAuthenticated ? 'authenticated' : 'unauthenticated');
      })
      .catch(() => {
        setStatus('unauthenticated');
      });
  }, []);

  // Another device changed the password (or the session was revoked): leave the app.
  useEffect(
    () =>
      onSessionExpired(() => {
        setIsNewSignup(false);
        setAddressSkipped(false);
        setStatus('unauthenticated');
      }),
    [],
  );

  async function login(email: string, password: string) {
    await loginRequest(email, password);
    setStatus('authenticated');
  }

  async function loginWithGoogleAccount(idToken: string) {
    const { isNewShop } = await loginWithGoogle(idToken, i18n.language);
    setIsNewSignup(Boolean(isNewShop));
    setStatus('authenticated');
  }

  async function verifySignup(gmail: string, code: string) {
    await verifyGmail(gmail, code);
    setIsNewSignup(true);
    setStatus('authenticated');
  }

  // Leaving the authenticated tree unmounts ShopProvider (dropping cached shop
  // data) and swaps the navigator to the logged-out stack, which starts at Welcome.
  async function logout() {
    try {
      await logoutRequest();
    } finally {
      await signOutGoogle().catch(() => undefined);
      signedOut();
    }
  }

  return (
    <AuthContext.Provider
      value={{
        addressSkipped,
        isNewSignup,
        login,
        loginWithGoogle: loginWithGoogleAccount,
        logout,
        skipAddress: () => setAddressSkipped(true),
        status,
        verifySignup,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }

  return context;
}
