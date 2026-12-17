import axios from 'axios';

import { t } from '../i18n';

export type ApiError = {
  /** HTTP status, or null when the server could not be reached. */
  status: number | null;
  /** Machine-readable code some endpoints add, e.g. "WRONG_PASSWORD". */
  code: string | null;
  /** Server messages (validation errors come as a list). */
  messages: string[];
  /** Raw response body, for endpoints that return extra fields with an error. */
  body: unknown;
};

export function parseApiError(error: unknown): ApiError {
  if (!axios.isAxiosError(error) || !error.response) {
    return { body: null, code: null, messages: [], status: null };
  }

  const body = error.response.data as { code?: unknown; message?: unknown } | undefined;
  const raw = body?.message;
  const messages = Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === 'string')
    : typeof raw === 'string'
      ? [raw]
      : [];

  return {
    body: error.response.data,
    code: typeof body?.code === 'string' ? body.code : null,
    messages,
    status: error.response.status,
  };
}

/** Error codes the backend sends that have their own translated message (errors.codes.*). */
const KNOWN_CODES = new Set([
  'account_suspended',
  'account_exists_password',
  'account_exists_google',
  'phone_in_use',
  'email_send_failed',
  'email_not_verified',
  'invalid_code',
  'code_expired',
  'too_many_attempts',
  'already_verified',
  'resend_cooldown',
  'too_many_requests',
  'phone_required',
  'request_limit',
  'unknown_qr',
  'request_closed',
  'name_required',
  'nothing_owed',
  'not_credit_customer',
  'balance_changed',
  'credit_off',
  'credit_blocked',
  'payments_unavailable',
  'invalid_signature',
  'ifsc_not_found',
  'ifsc_lookup_failed',
  'bank_details_required',
  'insufficient_balance',
  'bank_details_unavailable',
  'aadhaar_already_used',
  'kyc_required',
  'kyc_pending',
  'kyc_already_verified',
  'kyc_in_progress',
  'kyc_too_many_attempts',
  'kyc_unavailable',
  'kyc_check_failed',
  'kyc_upload_failed',
  'kyc_image_invalid',
  'kyc_image_too_large',
  'kyc_image_missing',
  'complaint_not_allowed',
  'complaint_exists',
  'complaint_limit',
  'complaint_closed',
  'complaint_read_only',
  'reply_required',
  'complaint_escalated',
  'WRONG_PASSWORD',
  'SAME_PASSWORD',
  'TOO_MANY_ATTEMPTS',
  'NO_PASSWORD',
]);

/**
 * A translated sentence for an API error. The backend's own (English) message
 * is never shown: known codes have their own text, everything else gets a
 * general message by kind, or `fallbackKey` (a translation key).
 */
export function friendlyErrorMessage(error: unknown, fallbackKey = 'errors.generic'): string {
  const { status, code } = parseApiError(error);
  if (status === null) return t('errors.network');
  if (code && KNOWN_CODES.has(code)) return t(`errors.codes.${code}`);
  if (status === 429) return t('errors.tooMany');
  if (status >= 500) return t('errors.server');
  if (status === 401) return t('errors.sessionExpired');
  return t(fallbackKey);
}
