import type { LedgerEntryType } from '../theme/theme';
import { apiRequest } from './client';
import type { NotificationStatus } from './notifications';

/** What a shop saves itself. */
export type EntryType = 'gave' | 'got';

export type ApiTransaction = {
  id: string;
  /** Short transaction ID (KP-XXXX-XXXX); null on old records. */
  ref: string | null;
  customerId: string;
  /** interest and kaapy_paid are added by Kaapy, never by the shop. */
  type: LedgerEntryType;
  /** Integer paise. */
  amount: number;
  note: string | null;
  /** Customer balance (paise) right after this entry. */
  balanceAfter: number;
  /** Server time, UTC ISO string. */
  createdAt: string;
  notification: { status: NotificationStatus };
  /** Interest entries: the month ('YYYY-MM'), the shop's 1% and Kaapy's 1% (paise). */
  interestPeriod?: string;
  shopShare?: number;
  kaapyShare?: number;
  /** Kaapy paid this much into the shop's Kaapy wallet for this entry (Kaapy-credit udhaar, the shop's 1%). */
  toShopWallet?: number;
  /** Cash collected for what Kaapy had paid: taken back from the shop's Kaapy wallet. */
  fromShopWallet?: number;
};

export type CreateTransactionResult = {
  transaction: ApiTransaction;
  balance: number;
};

export type TransactionPage = {
  items: ApiTransaction[];
  nextCursor: string | null;
  /** The customer's current balance in paise. */
  balance: number;
  /** What they still owe the shop itself (Kaapy-paid udhaar already withdrawn left out). */
  shopDue?: number;
  /** Kaapy-paid udhaar on this khata the shop already withdrew (paise). */
  receivedFromKaapy?: number;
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
 * The server emails the customer itself; the app sends nothing.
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
