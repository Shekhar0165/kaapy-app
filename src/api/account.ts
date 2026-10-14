import { apiRequest } from './client';
import { storeTokens, type AuthTokens } from './tokenStorage';

/**
 * Changes the password. The backend logs out every other device and returns a
 * fresh token pair for this one, which replaces the stored tokens.
 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const tokens = await apiRequest<AuthTokens>('/auth/change-password', {
    data: { currentPassword, newPassword },
    method: 'POST',
  });
  await storeTokens(tokens);
}
