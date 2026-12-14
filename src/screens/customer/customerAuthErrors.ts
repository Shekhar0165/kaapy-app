import axios from 'axios';

import { friendlyErrorMessage, parseApiError } from '../../api/errors';
import { t } from '../../i18n';

/**
 * A translated message for a failed Continue with Google. googleAuth throws
 * already-translated messages (cancelled, no Play services); a failed call to
 * the server never shows the server's English text.
 */
export function googleErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const { status } = parseApiError(error);
    return status === 401 ? t('customerLogin.googleFailed') : friendlyErrorMessage(error, 'customerLogin.googleFailed');
  }
  return error instanceof Error && error.message ? error.message : t('customerLogin.googleFailed');
}

/** Seconds to wait from a resend_cooldown answer, or null for any other error. */
export function cooldownSeconds(error: unknown): number | null {
  const { code, body } = parseApiError(error);
  if (code !== 'resend_cooldown') return null;
  const seconds = Number((body as { retryAfterSeconds?: unknown } | null)?.retryAfterSeconds);
  return seconds > 0 ? seconds : 60;
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const MIN_PASSWORD_LENGTH = 8;
