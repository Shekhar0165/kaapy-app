import axios, { type InternalAxiosRequestConfig } from 'axios';

import { apiConfig } from './config';
import { refreshTokens } from './auth';
import { emitSessionExpired } from './sessionEvents';
import { clearStoredTokens, getStoredTokens, type AuthTokens } from './tokenStorage';

type RetriableRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean;
};

// Endpoints that don't use the access token; a 401 from them is a real answer.
const PUBLIC_AUTH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/verify-gmail',
  '/auth/google',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/refresh-token',
  '/auth/logout',
];

export const axiosClient = axios.create({
  baseURL: apiConfig.baseUrl,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

// Refresh tokens are single-use, so concurrent 401s must share one refresh.
let refreshInFlight: Promise<AuthTokens> | null = null;

function refreshOnce(refreshToken: string): Promise<AuthTokens> {
  refreshInFlight ??= refreshTokens(refreshToken).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

axiosClient.interceptors.request.use(async config => {
  const tokens = await getStoredTokens();

  if (tokens) {
    config.headers.Authorization = `Bearer ${tokens.accessToken}`;
  }

  return config;
});

axiosClient.interceptors.response.use(
  response => response,
  async error => {
    const config = error.config as RetriableRequestConfig | undefined;
    const isPublicAuthRequest = PUBLIC_AUTH_PATHS.some(path => config?.url?.startsWith(path));

    if (error.response?.status !== 401 || !config || config._retry || isPublicAuthRequest) {
      return Promise.reject(error);
    }

    config._retry = true;
    const tokens = await getStoredTokens();

    if (!tokens) {
      return Promise.reject(error);
    }

    try {
      const refreshedTokens = await refreshOnce(tokens.refreshToken);
      config.headers.Authorization = `Bearer ${refreshedTokens.accessToken}`;
      return axiosClient(config);
    } catch (refreshError) {
      // Only a rejected refresh means the session is over; network errors keep it.
      if (axios.isAxiosError(refreshError) && refreshError.response) {
        await clearStoredTokens();
        emitSessionExpired();
      }
      return Promise.reject(refreshError);
    }
  },
);
