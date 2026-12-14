import type { LedgerEntryType } from '../theme/theme';
import { apiRequest } from './client';

/**
 * The shop's History tab: every money movement, newest first. Amounts in
 * paise, times as ISO strings. Cursor paging: pass nextCursor back as cursor.
 */

/** gave: "You gave"; got: money in (got, paid online, wallet, Kaapy); payouts: withdrawals and cash-outs. */
export type ShopHistoryFilter = 'all' | 'gave' | 'got' | 'interest' | 'payouts';

export type ShopHistoryItem =
  | {
      id: string;
      source: 'entry';
      at: string;
      type: LedgerEntryType;
      amount: number;
      customerId: string;
      customerName: string;
      note: string | null;
    }
  | {
      id: string;
      source: 'withdrawal';
      at: string;
      amount: number;
      netAmount: number;
      status: 'pending' | 'paid' | 'failed';
      bankName: string;
      accountNumberLast4: string;
    }
  | {
      id: string;
      source: 'cash_out';
      at: string;
      amount: number;
      netAmount: number;
      status: 'pending' | 'paid';
      customerId: string;
      customerName: string;
    };

/** totals are all-time (not filtered): gave = every "You gave"; got = got + paid online + wallet + Kaapy paid. */
export type ShopHistory = { items: ShopHistoryItem[]; nextCursor: string | null; totals: { gave: number; got: number } };

export function fetchShopHistory(
  params: { filter?: ShopHistoryFilter; cursor?: string | null; limit?: number } = {},
): Promise<ShopHistory> {
  return apiRequest<ShopHistory>('/shops/me/history', {
    params: { cursor: params.cursor ?? undefined, filter: params.filter ?? 'all', limit: params.limit ?? 30 },
  });
}
