import type { LedgerEntryType } from '../theme/theme';
import { apiRequest } from './client';
import type { RecordComplaint } from './complaints';

/**
 * The shop's History tab: every money movement, newest first. Amounts in
 * paise, times as ISO strings. Cursor paging: pass nextCursor back as cursor.
 */

/** gave: "You gave"; got: money in (got, paid online, wallet, Kaapy); payouts: withdrawals and cash-outs. */
export type ShopHistoryFilter = 'all' | 'gave' | 'got' | 'interest' | 'payouts';

export type ShopHistoryItem =
  | {
      id: string;
      /** Short transaction ID (KP-XXXX-XXXX, withdrawals WD-XXXX-XXXX); null on old records. */
      ref: string | null;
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
      /** Short transaction ID (KP-XXXX-XXXX, withdrawals WD-XXXX-XXXX); null on old records. */
      ref: string | null;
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
      /** Short transaction ID (KP-XXXX-XXXX, withdrawals WD-XXXX-XXXX); null on old records. */
      ref: string | null;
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

// ---- One record's details ----------------------------------------------------

export type RecordSource = 'entry' | 'payment' | 'withdrawal' | 'cash_out';

/** A record saved together with this one or created by it (a "gave"'s wallet part, a payment's khata entries...). */
export type RelatedRecord = { ref: string | null; source: RecordSource; type?: LedgerEntryType; amount: number };

/**
 * One record's details (Transaction details screen), for the shop or the
 * customer. Amounts in paise, times as ISO strings; fields that don't apply
 * are left out.
 */
export type RecordDetails = {
  ref: string;
  source: RecordSource;
  /** Entries: the entry type. */
  type?: LedgerEntryType;
  amount: number;
  /** Entries, withdrawals, cash-outs: when it was saved; payments: when paid (else created). */
  at: string;
  /** Payments ('created' | 'paid' | 'failed'), withdrawals and cash-outs ('pending' | 'paid' | 'failed'). */
  status?: string;
  /** Entries (customers: only when the shop shares notes). */
  note?: string | null;
  shop?: { id: string; name: string };
  /** Shop: the khata (id, the name the shop saved). Customer: their khata id and their own name. */
  customer?: { id: string; name: string };
  /** Entries: the khata balance right after it (positive: the customer owes the shop). */
  balanceAfter?: number;
  /** Entries: Kaapy money that moved with it (only what happened). */
  moneyMoved?: { kaapyPaidShop?: number; walletPaid?: number; cashBackFromShopWallet?: number; toCustomerWallet?: number };
  related?: RelatedRecord[];
  /** Entries, shop only: how the customer was told. */
  notification?: { status: string };
  /** Interest entries: the month ('YYYY-MM'); the shares are shop only. */
  interestPeriod?: string;
  shopShare?: number;
  kaapyShare?: number;
  /** Payments: how it was split. */
  allocation?: { kaapyDebt: number; shops: { khataId: string; shopId: string; shopName: string; amount: number }[]; wallet: number } | null;
  /** Withdrawals. */
  bank?: { bankName: string; accountNumberLast4: string };
  failureReason?: string | null;
  /** Payments, withdrawals, cash-outs. */
  paidAt?: string | null;
  /** Withdrawals, cash-outs. */
  netAmount?: number;
  feesDeducted?: number;
  payBy?: string;
  paymentReference?: string | null;
  /** The viewer's complaints about it (shop: also those customers sent to it), newest first. */
  complaints?: RecordComplaint[];
  /** Where the viewer can send a new complaint (false while one is still open there). */
  canComplain?: { shop: boolean; kaapy: boolean };
};

/** The shop's record with this ref. Errors: 404 when it isn't the shop's (or doesn't exist). */
export function fetchShopRecord(ref: string): Promise<RecordDetails> {
  return apiRequest<RecordDetails>(`/shops/me/history/items/${encodeURIComponent(ref)}`);
}
