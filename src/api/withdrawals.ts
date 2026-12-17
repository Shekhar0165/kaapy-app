import { apiRequest } from './client';

/**
 * The shop's bank account and Kaapy balance: money customers paid online (or
 * from their Kaapy wallet) that Kaapy holds for the shop until it withdraws.
 */

export type AccountType = 'savings' | 'current';

/** Bank details as the app sees them: never the full account number. */
export type BankDetails = {
  holderName: string;
  accountNumberLast4: string;
  ifsc: string;
  bankName: string;
  branch: string;
  city: string;
  accountType: AccountType;
  updatedAt: string;
};

export type IfscDetails = { ifsc: string; bank: string; branch: string; city: string; state: string };

export type Withdrawal = {
  id: string;
  /** Short transaction ID (WD-XXXX-XXXX); null on old records. */
  ref: string | null;
  /** Taken from the Kaapy balance (paise). */
  amount: number;
  /** Kaapy's 1% interest share the shop held, kept back (paise). */
  feesDeducted: number;
  /** What reaches the bank account (paise). */
  netAmount: number;
  status: 'pending' | 'paid' | 'failed';
  bank: { bankName: string; accountNumberLast4: string; ifsc: string; holderName: string };
  /** Kaapy pays by this time: 24 hours after the request. */
  payBy: string;
  paidAt: string | null;
  paymentReference: string | null;
  failureReason: string | null;
  createdAt: string;
};

export type WithdrawalList = {
  /** Held by Kaapy for the shop (paise). */
  balance: number;
  feesOwed: number;
  /** What a full withdrawal sends: balance less the fees owed. */
  available: number;
  pendingTotal: number;
  items: Withdrawal[];
};

/** 4 letters, a 0, then 6 letters or digits (e.g. SBIN0001234). */
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
/** 9 to 18 digits, as Indian banks use. */
export const ACCOUNT_NUMBER_PATTERN = /^\d{9,18}$/;
/** The smallest withdrawal: ₹1. */
export const MIN_WITHDRAWAL = 100;

/** Errors: 404 ifsc_not_found, 503 ifsc_lookup_failed. */
export function lookupIfsc(ifsc: string): Promise<IfscDetails> {
  return apiRequest<IfscDetails>(`/banks/ifsc/${encodeURIComponent(ifsc)}`);
}

export async function fetchBank(): Promise<BankDetails | null> {
  // No bank account yet: the server sends an empty body.
  const bank = await apiRequest<BankDetails | '' | null>('/shops/me/bank');
  return bank || null;
}

/** Errors: 400, 404 ifsc_not_found, 503 ifsc_lookup_failed / bank_details_unavailable. */
export function saveBank(details: {
  holderName: string;
  accountNumber: string;
  ifsc: string;
  accountType: AccountType;
}): Promise<BankDetails> {
  return apiRequest<BankDetails>('/shops/me/bank', { data: details, method: 'PUT' });
}

export function fetchWithdrawals(): Promise<WithdrawalList> {
  return apiRequest<WithdrawalList>('/shops/me/withdrawals');
}

/** Same clientRequestId on a retry returns the same withdrawal. Errors: 400 bank_details_required / insufficient_balance. */
export function withdraw(amount: number, clientRequestId: string): Promise<Withdrawal> {
  return apiRequest<Withdrawal>('/shops/me/withdrawals', { data: { amount, clientRequestId }, method: 'POST' });
}
