import { apiRequest } from './client';
import type { NotificationStatus } from './notifications';

export type EntryType = 'gave' | 'got';

export type ApiTransaction = {
  id: string;
  customerId: string;
  type: EntryType;
  /** Integer paise. */
  amount: number;
  note: string | null;
  /** Customer balance (paise) right after this entry. */
  balanceAfter: number;
  /** Server time, UTC ISO string. */
  createdAt: string;
  notification: { status: NotificationStatus; smsDelivered: boolean };
};

export type CreateTransactionResult = {
  transaction: ApiTransaction;
  balance: number;
  /**
   * Built by the server; the app sends exactly this text. null when the shop
   * turned customer messages off (notification.status is 'skipped').
   */
  messageText: string | null;
  /** "+91XXXXXXXXXX" */
  customerPhone: string;
  hasEmail: boolean;
};

export type TransactionPage = {
  items: ApiTransaction[];
  nextCursor: string | null;
  /** The customer's current balance in paise. */
  balance: number;
};

export function fetchTransactions(
  customerId: string,
  params: { cursor?: string | null; limit?: number } = {},
): Promise<TransactionPage> {
  return apiRequest<TransactionPage>(`/customers/${encodeURIComponent(customerId)}/transactions`, {
    params: { cursor: params.cursor ?? undefined, limit: params.limit },
  });
}

/**
 * Saves an entry. There is deliberately no date: the server stamps it.
 * Resending the same clientRequestId returns the already-saved entry.
 */
export function createTransaction(
  customerId: string,
  input: { type: EntryType; amountPaise: number; note?: string; clientRequestId: string },
): Promise<CreateTransactionResult> {
  return apiRequest(`/customers/${encodeURIComponent(customerId)}/transactions`, {
    data: {
      amount: input.amountPaise,
      clientRequestId: input.clientRequestId,
      type: input.type,
      ...(input.note ? { note: input.note } : {}),
    },
    method: 'POST',
  });
}
