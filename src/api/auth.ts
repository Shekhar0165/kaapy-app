import axios from 'axios';
import { jwtDecode } from 'jwt-decode';

import { apiConfig } from './config';
import {
  clearStoredTokens,
  getStoredTokens,
  storeTokens,
  type AuthTokens,
} from './tokenStorage';

type LoginResponse = AuthTokens;

export type RegisterDetails = {
  gmail: string;
  password: string;
  fullName: string;
  shopName: string;
  /** The app language when signing up; the new shop starts with it. */
  language?: string;
};

/**
 * Register and resend only tell us a code was emailed. Outside production the
 * server also sends the code back for manual testing; the app deliberately
 * ignores it, so the owner always types the code from their inbox.
 */
export type VerificationSent = { status: 'verification_sent' };

type ForgotPasswordResponse = {
  message: string;
  resetCode?: string;
};

type ResetPasswordResponse = {
  message: string;
};

function isAccessTokenValid(accessToken: string): boolean {
  try {
    const decodedPayload = jwtDecode<{ exp?: number }>(accessToken);

    return typeof decodedPayload.exp === 'number' && decodedPayload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

export async function login(email: string, password: string): Promise<AuthTokens> {
  const url = `${apiConfig.baseUrl}/auth/login`;
  console.log('Login request:', { url });

  try {
    const { data } = await axios.post<LoginResponse>(
      url,
      { gmail: email, password },
      { timeout: 10000 },
    );

    console.log('Login response:', { hasAccessToken: Boolean(data.accessToken) });

    await storeTokens(data);
    return data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error('Login request failed:', {
        code: error.code,
        message: error.message,
        status: error.response?.status,
        url,
      });
    }

    throw error;
  }
}

/** Starts (or restarts) an email sign-up; safe to retry. */
export async function register(details: RegisterDetails): Promise<VerificationSent> {
  await axios.post(`${apiConfig.baseUrl}/auth/register`, details, { timeout: 15000 });
  return { status: 'verification_sent' };
}

/** Emails a new sign-up code (the server answers the same for any email). */
export async function resendVerification(gmail: string): Promise<VerificationSent> {
  await axios.post(
    `${apiConfig.baseUrl}/auth/resend-verification`,
    { gmail },
    { timeout: 15000 },
  );
  return { status: 'verification_sent' };
}

/** Confirms the emailed code and signs the new shop in (same tokens as login). */
export async function verifyGmail(gmail: string, code: string): Promise<AuthTokens> {
  const { data } = await axios.post<AuthTokens>(
    `${apiConfig.baseUrl}/auth/verify-gmail`,
    { gmail, code },
    { timeout: 10000 },
  );

  await storeTokens(data);
  return data;
}

export async function forgotPassword(gmail: string): Promise<ForgotPasswordResponse> {
  const { data } = await axios.post<ForgotPasswordResponse>(
    `${apiConfig.baseUrl}/auth/forgot-password`,
    { gmail },
    { timeout: 10000 },
  );

  return data;
}

export async function resetPassword(
  gmail: string,
  code: string,
  password: string,
): Promise<ResetPasswordResponse> {
  const { data } = await axios.post<ResetPasswordResponse>(
    `${apiConfig.baseUrl}/auth/reset-password`,
    { gmail, code, password },
    { timeout: 10000 },
  );

  return data;
}

export async function refreshTokens(refreshToken: string): Promise<AuthTokens> {
  const { data } = await axios.post<AuthTokens>(
    `${apiConfig.baseUrl}/auth/refresh-token`,
    { refreshToken },
    { headers: { Authorization: `Bearer ${refreshToken}` } },
  );

  await storeTokens(data);
  return data;
}

export async function restoreSession(): Promise<boolean> {
  const tokens = await getStoredTokens();

  if (!tokens) {
    return false;
  }

  if (isAccessTokenValid(tokens.accessToken)) {
    return true;
  }

  try {
    await refreshTokens(tokens.refreshToken);
    return true;
  } catch {
    await clearStoredTokens();
    return false;
  }
}

/**
 * Clears the local session first so logout always succeeds, then asks the
 * backend to revoke the refresh token in the background (failures ignored).
 */
export async function logout(): Promise<void> {
  const tokens = await getStoredTokens().catch(() => null);
  await clearStoredTokens();

  if (tokens?.refreshToken) {
    axios
      .post(
        `${apiConfig.baseUrl}/auth/logout`,
        { refreshToken: tokens.refreshToken },
        { timeout: 5000 },
      )
      .catch(() => undefined);
  }
}
