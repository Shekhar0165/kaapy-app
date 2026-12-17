import AsyncStorage from '@react-native-async-storage/async-storage';
import axios, { type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import { jwtDecode } from 'jwt-decode';

import type { Complaint, ComplaintPage, ComplaintReason, ComplaintRecipient, ComplaintStatus } from '../api/complaints';
import { apiConfig } from '../api/config';
import type { RecordDetails } from '../api/history';
import { kycUploadRequest, type KycPhoto, type KycView } from '../api/kyc';
import type { LedgerEntryType } from '../theme/theme';

/**
 * The customer side of the API. Its own tokens and client, kept apart from the
 * shop's (src/api), so the two sessions can never mix.
 */

export type CustomerTokens = { accessToken: string; refreshToken: string };

const TOKENS_KEY = '@kaapy/customer-tokens';
const PUBLIC_PATHS = ['/customer-auth/'];

export async function getCustomerTokens(): Promise<CustomerTokens | null> {
  const value = await AsyncStorage.getItem(TOKENS_KEY);
  if (!value) return null;
  try {
    return JSON.parse(value) as CustomerTokens;
  } catch {
    await AsyncStorage.removeItem(TOKENS_KEY);
    return null;
  }
}

function storeCustomerTokens(tokens: CustomerTokens): Promise<void> {
  return AsyncStorage.setItem(TOKENS_KEY, JSON.stringify({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }));
}

export function clearCustomerTokens(): Promise<void> {
  return AsyncStorage.removeItem(TOKENS_KEY);
}

// ---- Session-expired event ---------------------------------------------------

const expiredListeners = new Set<() => void>();

export function onCustomerSessionExpired(listener: () => void): () => void {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

// ---- Client ----------------------------------------------------------------

const client = axios.create({
  baseURL: apiConfig.baseUrl,
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
});

let refreshInFlight: Promise<CustomerTokens> | null = null;

async function refresh(refreshToken: string): Promise<CustomerTokens> {
  const { data } = await axios.post<CustomerTokens>(`${apiConfig.baseUrl}/customer-auth/refresh-token`, {
    refreshToken,
  });
  await storeCustomerTokens(data);
  return data;
}

function refreshOnce(refreshToken: string): Promise<CustomerTokens> {
  refreshInFlight ??= refresh(refreshToken).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

client.interceptors.request.use(async (config) => {
  const tokens = await getCustomerTokens();
  if (tokens && !PUBLIC_PATHS.some((path) => config.url?.startsWith(path))) {
    config.headers.Authorization = `Bearer ${tokens.accessToken}`;
  }
  return config;
});

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const isPublic = PUBLIC_PATHS.some((path) => config?.url?.startsWith(path));
    if (error.response?.status !== 401 || !config || config._retry || isPublic) return Promise.reject(error);

    config._retry = true;
    const tokens = await getCustomerTokens();
    if (!tokens) return Promise.reject(error);
    try {
      const fresh = await refreshOnce(tokens.refreshToken);
      config.headers.Authorization = `Bearer ${fresh.accessToken}`;
      return client(config);
    } catch (refreshError) {
      // Only a rejected refresh ends the session; network errors keep it.
      if (axios.isAxiosError(refreshError) && refreshError.response) {
        await clearCustomerTokens();
        expiredListeners.forEach((listener) => listener());
      }
      return Promise.reject(refreshError);
    }
  },
);

async function request<T>(path: string, options: AxiosRequestConfig = {}): Promise<T> {
  const response = await client.request<T>({ ...options, url: path });
  return response.data;
}

// ---- Types -----------------------------------------------------------------

/** The location the customer chose to share (one fix, never tracked), with the area found for it. */
export type CustomerLocation = {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  /** Empty when the server could not look the area up. */
  area: string;
  city: string;
  state: string;
  pincode: string;
  updatedAt: string;
};

export type CustomerProfile = {
  id: string;
  email: string;
  /** E.164, "+91XXXXXXXXXX", verified by an SMS code. Null until the customer adds it. */
  phone: string | null;
  name: string | null;
  language: string;
  /** Null until the customer shares one; they can change or remove it in Account. */
  location: CustomerLocation | null;
};

/** A Kaapy shop as a customer sees it: never the owner's name, email or phone. */
export type CustomerShop = {
  id: string;
  name: string;
  /** Area or landmark; empty when unknown. */
  area: string;
  city: string;
  /** From the customer's saved location; null without one, or when the shop has no map point. */
  distanceMeters: number | null;
  /** The customer's khata at this shop, if they have one. */
  khata: { id: string; balance: number } | null;
};

export type CustomerShopPage = {
  items: CustomerShop[];
  page: number;
  total: number;
  hasMore: boolean;
  /** distance: nearest first (a location is saved); name: A to Z. */
  sortedBy: 'distance' | 'name';
};

/** Asking a shop to open a khata (by scanning its QR code or from its page). */
export type KhataRequest = {
  id: string;
  shopId: string;
  status: 'pending' | 'accepted' | 'declined';
  source: 'qr' | 'app';
  createdAt: string;
  decidedAt: string | null;
};

export type CustomerShopDetail = Omit<CustomerShop, 'khata'> & {
  address: { line1: string; line2: string | null; city: string; state: string; pincode: string } | null;
  khata: { id: string; balance: number; lastEntryAt: string | null } | null;
  /** The latest request to this shop, if any. */
  request: KhataRequest | null;
  /** Requests still allowed today (3 a day, India time). */
  requestsLeftToday: number;
};

/**
 * requested: sent; already_requested: one is still waiting at that shop;
 * khata_exists: there is a khata already (khataId).
 */
export type KhataRequestOutcome = {
  shopId: string;
  shopName: string;
  outcome: 'requested' | 'already_requested' | 'khata_exists';
  request: KhataRequest | null;
  khataId: string | null;
  requestsLeftToday: number;
};

/** Khata requests a customer may send per day (India time), as the server enforces. */
export const KHATA_REQUESTS_PER_DAY = 3;

export type Khata = {
  /** The shop's customer record id. */
  id: string;
  shopId: string;
  shopName: string;
  shopCity: string | null;
  /** The name this shop saved for you. */
  nameAtShop: string;
  /** Paise. Positive: you owe the shop. Negative: you paid in advance. */
  balance: number;
  lastEntryAt: string | null;
};

/** ₹100 to start. used: owed across shops now (advances not counted). */
/** off: not turned on yet; on: usable; blocked: owes Kaapy after a shop cashed out. */
export type CreditStatus = 'off' | 'on' | 'blocked';
export type KaapyCredit = {
  status: CreditStatus;
  limit: number;
  used: number;
  /** What the customer can spend now: credit left (when on) plus their Kaapy wallet. */
  available: number;
  /** Prepaid money with Kaapy (an online payment beyond what was owed); it pays new udhaar automatically. */
  wallet?: number;
};

/** What the customer owes Kaapy after a shop cashed out their khata. */
export type KaapyDebt = {
  id: string;
  shopName: string;
  principal: number;
  outstanding: number;
  status: 'open' | 'closed';
  createdAt: string;
};

export type CustomerCredit = {
  credit: KaapyCredit;
  termsAcceptedAt: string | null;
  debts: KaapyDebt[];
  debtTotal: number;
  /** The customer's Kaapy wallet (paise). */
  wallet?: number;
};

export function fetchCustomerCredit(): Promise<CustomerCredit> {
  return request<CustomerCredit>('/customer/credit');
}

/** Turns Kaapy credit on: the customer agrees to 2% a month on what they owe, charged on the 1st. */
export function turnOnCredit(): Promise<CustomerCredit> {
  return request<CustomerCredit>('/customer/credit/turn-on', { method: 'POST' });
}

export type KhataList = {
  items: Khata[];
  totalDue: number;
  totalAdvance: number;
  /** No verified phone number yet, so no khatas can be found. */
  needsPhone: boolean;
  /** Kaapy credit (paise): one limit across all shops, refilled as they pay back. */
  credit: KaapyCredit;
};

export type KhataEntry = {
  id: string;
  /** Short transaction ID (KP-XXXX-XXXX); null on old records. */
  ref: string | null;
  /** 'gave': you took; 'got': you paid; 'interest': monthly 2%; 'kaapy_paid': Kaapy paid the shop for you. */
  type: LedgerEntryType;
  amount: number;
  note: string | null;
  balanceAfter: number;
  createdAt: string;
};

export type KhataEntriesPage = { khata: Khata; items: KhataEntry[]; nextCursor: string | null };

export type CustomerNotification = {
  id: string;
  khataId: string;
  shopId: string;
  shopName: string;
  type: LedgerEntryType;
  amount: number;
  balanceAfter: number;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
};

export type NotificationPage = { items: CustomerNotification[]; nextCursor: string | null; unreadCount: number };

// ---- Calls -----------------------------------------------------------------

type SignInResult = CustomerTokens & { isNewAccount: boolean };

async function startSession(data: SignInResult): Promise<{ isNewAccount: boolean }> {
  await storeCustomerTokens(data);
  return { isNewAccount: data.isNewAccount };
}

/** Trades a Google ID token (Continue with Google) for a Kaapy customer session. */
export async function signInWithGoogleToken(idToken: string, language: string): Promise<{ isNewAccount: boolean }> {
  return startSession(
    await request<SignInResult>('/customer-auth/google', { data: { idToken, language }, method: 'POST' }),
  );
}

/**
 * Starts an email + password sign-up: the server emails a 6-digit code, and
 * the account exists only once verifyCustomerEmail confirms it.
 */
export const registerCustomer = (details: { name?: string; email: string; password: string; language: string }) =>
  request<{ status: 'code_sent' }>('/customer-auth/register', { data: details, method: 'POST' });

/** A new sign-up code. Fails with resend_cooldown (retryAfterSeconds) within a minute of the last one. */
export const resendCustomerVerification = (email: string) =>
  request<{ status: 'code_sent' }>('/customer-auth/resend-verification', { data: { email }, method: 'POST' });

/** Confirms the sign-up code: creates the account and starts its session. */
export async function verifyCustomerEmail(email: string, code: string): Promise<{ isNewAccount: boolean }> {
  return startSession(
    await request<SignInResult>('/customer-auth/verify-email', { data: { code, email }, method: 'POST' }),
  );
}

export async function loginCustomer(email: string, password: string): Promise<{ isNewAccount: boolean }> {
  return startSession(
    await request<SignInResult>('/customer-auth/login', { data: { email, password }, method: 'POST' }),
  );
}

export const customerForgotPassword = (email: string) =>
  request<{ status: 'code_sent' }>('/customer-auth/forgot-password', { data: { email }, method: 'POST' });

export const customerResetPassword = (email: string, code: string, password: string) =>
  request<{ message: string }>('/customer-auth/reset-password', { data: { code, email, password }, method: 'POST' });

/** True when a saved session still works (refreshed when the access token has expired). */
export async function restoreCustomerSession(): Promise<boolean> {
  const tokens = await getCustomerTokens();
  if (!tokens) return false;
  try {
    const { exp } = jwtDecode<{ exp?: number }>(tokens.accessToken);
    if (typeof exp === 'number' && exp * 1000 > Date.now()) return true;
  } catch {
    // Unreadable: try a refresh.
  }
  try {
    await refreshOnce(tokens.refreshToken);
    return true;
  } catch (error) {
    // Offline: keep the session and try again later.
    if (axios.isAxiosError(error) && !error.response) return true;
    await clearCustomerTokens();
    return false;
  }
}

export async function signOutCustomer(deviceToken: string | null): Promise<void> {
  const tokens = await getCustomerTokens();
  await clearCustomerTokens();
  if (!tokens) return;
  await request('/customer-auth/logout', {
    data: { refreshToken: tokens.refreshToken, ...(deviceToken ? { deviceToken } : {}) },
    method: 'POST',
  }).catch(() => undefined);
}

export const getCustomerProfile = () => request<CustomerProfile>('/customer/me');

export const updateCustomerProfile = (changes: { name?: string | null; language?: string }) =>
  request<CustomerProfile>('/customer/me', { data: changes, method: 'PATCH' });

/** Saves the phone number an SMS code just proved (the Firebase ID token of that check). */
export const verifyCustomerPhone = (idToken: string) =>
  request<CustomerProfile>('/customer/me/phone', { data: { idToken }, method: 'POST' });

/**
 * Testing only (the server has CUSTOMER_PHONE_TEST_OTP set): asks to confirm a
 * number without an SMS. 503 phone_verification_unavailable when test mode is off.
 */
export const startTestPhoneCode = (phone: string) =>
  request<{ method: 'test' }>('/customer/me/phone/test-code', { data: { phone }, method: 'POST' });

/** Testing only: confirms the number with the server's fixed test code. */
export const confirmTestPhoneCode = (phone: string, code: string) =>
  request<CustomerProfile>('/customer/me/phone/test-confirm', { data: { code, phone }, method: 'POST' });

export const removeCustomerPhone = () => request<CustomerProfile>('/customer/me/phone', { method: 'DELETE' });

/** Saves the location the customer just shared from this phone. 429 too_many_requests after 5 a minute. */
export const setCustomerLocation = (fix: { latitude: number; longitude: number; accuracyMeters?: number }) =>
  request<CustomerProfile>('/customer/me/location', { data: fix, method: 'PUT' });

export const removeCustomerLocation = () => request<CustomerProfile>('/customer/me/location', { method: 'DELETE' });

/** Every Kaapy shop, nearest first from the saved location (A to Z without one). */
export const fetchShops = (options: { search?: string; page?: number } = {}) =>
  request<CustomerShopPage>('/customer/shops', {
    params: { limit: 30, page: options.page ?? 1, search: options.search || undefined },
  });

export const fetchShop = (shopId: string) =>
  request<CustomerShopDetail>(`/customer/shops/${encodeURIComponent(shopId)}`);

/** Errors: 400 phone_required, 404, 429 request_limit. */
export const requestKhata = (shopId: string) =>
  request<KhataRequestOutcome>(`/customer/shops/${encodeURIComponent(shopId)}/khata-request`, { method: 'POST' });

/** The text read from a shop's QR code. Errors: 404 unknown_qr, 400 phone_required, 429 request_limit. */
export const requestKhataByQr = (qr: string) =>
  request<KhataRequestOutcome>('/customer/khata-requests/qr', { data: { qr }, method: 'POST' });

export const fetchKhatas = () => request<KhataList>('/customer/khatas');

export const fetchKhataEntries = (khataId: string, cursor?: string | null) =>
  request<KhataEntriesPage>(`/customer/khatas/${encodeURIComponent(khataId)}/transactions`, {
    params: { cursor: cursor ?? undefined, limit: 30 },
  });

export const registerDevice = (token: string, platform: 'android' | 'ios') =>
  request<void>('/customer/devices', { data: { platform, token }, method: 'POST' });

export const fetchNotifications = (cursor?: string | null) =>
  request<NotificationPage>('/customer/notifications', { params: { cursor: cursor ?? undefined, limit: 30 } });

export const markNotificationsRead = (ids?: string[]) =>
  request<{ unreadCount: number }>('/customer/notifications/read', {
    data: ids ? { ids } : {},
    method: 'POST',
  });

// ---- Online payments (Razorpay) and the Kaapy wallet ----------------------

/** What the customer owes now, for the Pay screen. All money in paise. */
export type PaymentSummary = {
  /** False until Kaapy turns online payments on. */
  enabled: boolean;
  minAmount: number;
  maxAmount: number;
  wallet: number;
  due: {
    total: number;
    /** Owed to Kaapy after a shop cashed out; paid first. */
    kaapyDebt: number;
    /** Oldest first: the order a payment clears them in. */
    shops: { khataId: string; shopId: string; shopName: string; balance: number }[];
  };
};

/** A Razorpay order the app opens Checkout with. */
export type PaymentOrder = {
  paymentId: string;
  orderId: string;
  amount: number;
  currency: 'INR';
  keyId: string;
  name: string;
  description: string;
  prefill: { email: string; contact: string | null };
};

/** How a payment was split: Kaapy debt first, then shops oldest first, the rest to the wallet. */
export type PaymentAllocation = {
  kaapyDebt: number;
  shops: { khataId: string; shopName: string; amount: number }[];
  wallet: number;
};

export type Payment = {
  id: string;
  /** Short transaction ID (KP-XXXX-XXXX); null on old records. */
  ref: string | null;
  orderId: string;
  amount: number;
  status: 'created' | 'paid' | 'failed';
  allocation: PaymentAllocation | null;
  createdAt: string;
  paidAt: string | null;
};

export const fetchPaymentSummary = () => request<PaymentSummary>('/customer/payments/summary');

/** Errors: 503 payments_unavailable, 403 account_suspended. */
export const createPaymentOrder = (amount: number) =>
  request<PaymentOrder>('/customer/payments/order', { data: { amount }, method: 'POST' });

/** Confirms a Checkout payment (idempotent). Errors: 400 invalid_signature, 404. */
export const verifyPayment = (details: { orderId: string; razorpayPaymentId: string; signature: string }) =>
  request<Payment>('/customer/payments/verify', { data: details, method: 'POST' });

/** Newest first, the latest 50. */
export const fetchPayments = () => request<Payment[]>('/customer/payments');

// ---- History ---------------------------------------------------------------

/** took: udhaar taken; paid: paid at a shop, from the wallet, or online; interest: monthly 2%. */
export type CustomerHistoryFilter = 'all' | 'took' | 'paid' | 'interest';

export type CustomerHistoryItem =
  /**
   * type is the shop's ledger type: 'gave' = they took udhaar; 'got' = they paid the shop;
   * 'wallet_paid' = their Kaapy wallet paid the shop; 'kaapy_paid' = Kaapy paid the shop for them
   * (they now owe Kaapy); 'to_wallet' = extra cash paid at a shop went into their Kaapy wallet.
   * 'paid_online' entries never appear: the 'payment' item covers them.
   */
  | {
      id: string;
      ref: string | null;
      source: 'entry';
      at: string;
      type: 'gave' | 'got' | 'interest' | 'wallet_paid' | 'kaapy_paid' | 'to_wallet';
      amount: number;
      shopId: string;
      shopName: string;
      note: string | null;
    }
  /** A paid online payment (top-up), with where it went. */
  | {
      id: string;
      ref: string | null;
      source: 'payment';
      at: string;
      amount: number;
      allocation: { kaapyDebt: number; shops: { shopName: string; amount: number }[]; wallet: number };
    };

/** totals are all-time (not filtered): took = every 'gave'; paid = 'got' entries + paid online payments. */
export type CustomerHistory = {
  items: CustomerHistoryItem[];
  nextCursor: string | null;
  totals: { took: number; paid: number };
};

/** Newest first. A customer without a verified phone has only payment items. */
export const fetchCustomerHistory = (params: { filter?: CustomerHistoryFilter; cursor?: string | null } = {}) =>
  request<CustomerHistory>('/customer/history', {
    params: { cursor: params.cursor ?? undefined, filter: params.filter ?? 'all', limit: 30 },
  });

/** The customer's record (entry or payment) with this ref. Errors: 404 when it isn't theirs (or doesn't exist). */
export const fetchCustomerRecord = (ref: string) =>
  request<RecordDetails>(`/customer/history/items/${encodeURIComponent(ref)}`);

// ---- Kaapy score -----------------------------------------------------------

/** 85-100 excellent, 70-84 good, 50-69 fair, 0-49 poor. */
export type ScoreBand = 'excellent' | 'good' | 'fair' | 'poor';
/** good_cycle: paid back on time (a good repayment cycle). */
export type ScoreEventType = 'on_time' | 'partial' | 'late' | 'recovered' | 'good_cycle';

/** One change to the score. Money in paise. */
export type ScoreEvent = {
  id: string;
  type: ScoreEventType;
  /** Points actually applied (after the 0..100 clamp), e.g. -10, +3, +8. */
  delta: number;
  scoreAfter: number;
  /** "YYYY-MM": the statement reviewed (on_time, partial, late); null for recovered. */
  period: string | null;
  /** The statement amount. */
  due: number | null;
  /** Paid towards it during the month. */
  paid: number | null;
  /** late/partial: late months in a row, this one included; recovered: months in the run. */
  lateMonths: number | null;
  createdAt: string;
};

/** Made on the 1st (after interest): everything owed then, to pay by the next 1st. Money in paise. */
export type ScoreStatement = {
  /** "2026-12". */
  period: string;
  /** Owed on the 1st, interest included (shops + Kaapy). */
  due: number;
  shopsDue: number;
  kaapyDue: number;
  /** The next 1st, 00:00 India time. */
  dueBy: string;
  /** Paid so far (live while open; final once reviewed). */
  paid: number;
  outcome: 'open' | 'on_time' | 'partial' | 'late' | 'nothing_due';
};

/** Set while the customer is late: paying `remaining` gives `pointsBack` back. Money in paise. */
export type ScoreOverdue = {
  remaining: number;
  lateMonths: number;
  pointsLost: number;
  /** pointsLost - 2 per late month, at least 0. */
  pointsBack: number;
  /** The first late review. */
  since: string;
} | null;

export type LimitChangeReason =
  | 'good_cycle'
  | 'partial_bill'
  | 'late_bill'
  | 'late_bill_twice'
  | 'overdue_60_days'
  | 'score_below_step'
  | 'shop_cash_out'
  | 'admin';

/** What the next limit step needs: have / need, and whether it is met. */
export type LimitRequirement = { key: 'score' | 'cycles' | 'age' | 'shops' | 'online'; have: number; need: number; ok: boolean };

/** The credit limit and how it grows. Money in paise. */
export type LimitProgress = {
  limit: number;
  /** Nobody goes above it (₹5,000). */
  max: number;
  /** null: already at the maximum. */
  next: { limit: number; requirements: LimitRequirement[] } | null;
  /** On-time repayments that still won't raise the limit (after a partly paid bill). */
  frozenCycles: number;
  goodCycles: number;
  /** The repayment running now: counts if at least minUse was used and it is all paid back between countsAfter and payBy. */
  cycle: { startedAt: string; payBy: string; countsAfter: string; peakUsed: number; limitAtStart: number; minUse: number } | null;
  /** Newest first. */
  history: { id: string; reason: LimitChangeReason; before: number; after: number; createdAt: string; freezeCycles: number | null }[];
};

/** The customer's Kaapy score (0-100, starts at 75). Paying back on time raises it and the credit limit. */
export type KaapyScore = {
  score: number;
  max: 100;
  band: ScoreBand;
  overdue: ScoreOverdue;
  /** The latest statement (usually open); null before the first 1st. */
  current: ScoreStatement | null;
  /** Newest first, the last 30. */
  events: ScoreEvent[];
  /** The credit limit and what the next step needs (missing on older servers). */
  limit?: LimitProgress | null;
};

/** Also checks for recovery on the spot, so a payment just made shows up at once. */
export const fetchScore = () => request<KaapyScore>('/customer/score');

// ---- KYC (Aadhaar) ---------------------------------------------------------

export const fetchCustomerKyc = () => request<KycView>('/customer/kyc');

/** Errors: 409 aadhaar_already_used / kyc_pending / kyc_already_verified, 429 kyc_too_many_attempts, 503 kyc_unavailable. */
export const submitCustomerKyc = (photos: { front: KycPhoto; back: KycPhoto; selfie: KycPhoto }) =>
  request<KycView>('/customer/kyc', kycUploadRequest(photos));

// ---- Complaints ------------------------------------------------------------

/**
 * About one of the customer's records: to the shop (khata entries only) or to
 * Kaapy. Errors: 404, 400 complaint_not_allowed, 409 complaint_exists
 * {complaintRef}, 429 complaint_limit (5 a day).
 */
export const createCustomerComplaint = (details: {
  recordRef: string;
  sentTo: ComplaintRecipient;
  reason: ComplaintReason;
  message?: string;
}) =>
  request<Complaint>('/customer/complaints', {
    data: {
      reason: details.reason,
      recordRef: details.recordRef,
      sentTo: details.sentTo,
      ...(details.message ? { message: details.message } : {}),
    },
    method: 'POST',
  });

/** Newest first. */
export const fetchCustomerComplaints = (params: { status?: ComplaintStatus; cursor?: string | null; limit?: number } = {}) =>
  request<ComplaintPage>('/customer/complaints', {
    params: { cursor: params.cursor ?? undefined, limit: params.limit ?? 30, status: params.status },
  });

export const fetchCustomerComplaint = (ref: string) => request<Complaint>(`/customer/complaints/${encodeURIComponent(ref)}`);

/** A follow-up on an open complaint. Errors: 409 complaint_closed. */
export const replyToCustomerComplaint = (ref: string, text: string) =>
  request<Complaint>(`/customer/complaints/${encodeURIComponent(ref)}/replies`, { data: { text }, method: 'POST' });

/**
 * Sends a complaint to the shop on to Kaapy, with the replies so far: a new,
 * linked complaint. Errors: 409 complaint_escalated / complaint_exists {complaintRef}.
 */
export const escalateCustomerComplaint = (ref: string) =>
  request<Complaint>(`/customer/complaints/${encodeURIComponent(ref)}/escalate`, { method: 'POST' });
