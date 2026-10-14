import { apiRequest } from './client';

export const SMS_RESULTS = [
  'sent',
  'no_sim',
  'permission_denied',
  'no_service',
  'radio_off',
  'generic_failure',
  'timeout',
  'unsupported_platform',
  'unknown',
  'limit_exceeded',
  'invalid_number',
  'sim_not_ready',
] as const;
export type SmsResult = (typeof SMS_RESULTS)[number];

export type NotificationStatus = 'pending' | 'sms_sent' | 'email_sent' | 'not_delivered' | 'unknown' | 'skipped';

export type NotificationState = {
  transactionId: string;
  status: NotificationStatus;
  smsResult: SmsResult | null;
  smsErrorCode: number | null;
  smsDelivered: boolean;
  emailSent: boolean;
};

/**
 * Tells the backend how the SMS attempt went. The backend decides the rest
 * (email fallback) using only its own stored data.
 */
export function reportNotification(
  transactionId: string,
  body: { smsResult: SmsResult; smsErrorCode?: number } | { delivered: true },
): Promise<NotificationState> {
  return apiRequest<NotificationState>(
    `/transactions/${encodeURIComponent(transactionId)}/notification`,
    { data: body, method: 'POST', timeout: 20000 },
  );
}

type Listener = (state: NotificationState) => void;
const listeners = new Set<Listener>();

/** Fired whenever the backend returns a fresh notification state for an entry. */
export function onNotificationUpdated(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitNotificationUpdated(state: NotificationState): void {
  listeners.forEach((listener) => listener(state));
}
