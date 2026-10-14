import axios from 'axios';

import { apiConfig } from '../api/config';
import { storeTokens, type AuthTokens } from '../api/tokenStorage';

export type GoogleUser = {
  id: string;
  gmail: string;
  fullName: string;
  shopName: string;
};

export type GoogleLoginResponse = AuthTokens & {
  user: GoogleUser;
  /** True when this sign-in created the shop (the app then asks for its address). */
  isNewShop?: boolean;
};

/** `language` only applies if this sign-in creates the shop; an existing shop keeps its own. */
export async function loginWithGoogle(idToken: string, language?: string): Promise<GoogleLoginResponse> {
  const url = `${apiConfig.baseUrl}/auth/google`;
  console.log('[GoogleAuthApi] sending token to backend', {
    url,
    tokenLength: idToken.length,
  });

  try {
    const { data } = await axios.post<GoogleLoginResponse>(
      url,
      { idToken, ...(language ? { language } : {}) },
      { timeout: 10000 },
    );

    console.log('[GoogleAuthApi] backend success', {
      hasAccessToken: Boolean(data.accessToken),
      hasUser: Boolean(data.user),
    });
    await storeTokens(data);
    return data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error('[GoogleAuthApi] backend request failed', {
        code: error.code,
        status: error.response?.status,
        response: error.response?.data,
        url,
      });
    } else {
      console.error('[GoogleAuthApi] unexpected request error', error);
    }
    throw error;
  }
}