import { apiRequest } from './client';

/**
 * What a shop may know about a customer's Kaapy credit: only what they can
 * spend now (never their limit, wallet, or what they owe elsewhere).
 * off: they haven't turned Kaapy credit on yet.
 */
export type ShopCustomerCredit = {
  status: 'off' | 'on';
  /** What they can spend on udhaar now (paise). */
  available: number;
};

export type ApiCustomer = {
  id: string;
  name: string;
  /** E.164, "+91XXXXXXXXXX". */
  phone: string;
  email: string | null;
  /** Integer paise. Positive: the customer owes the shop. Negative: advance. */
  balance: number;
  /**
   * What the customer still owes the shop itself (paise): Kaapy-paid udhaar
   * the shop already withdrew counts as received (the customer owes Kaapy).
   */
  shopDue?: number;
  /** Kaapy-paid udhaar on this khata the shop has already withdrawn (paise). */
  receivedFromKaapy?: number;
  lastEntryAt: string | null;
  /** The customer uses the Kaapy app with this number, so entries reach them there. */
  hasApp?: boolean;
  /**
   * Only on a single customer: their Kaapy credit (one limit across all
   * shops, paise). null: no customer account, so no limit.
   */
  credit?: ShopCustomerCredit | null;
  createdAt: string;
  updatedAt: string;
};

export type CustomerFilter = 'all' | 'due' | 'settled';

export type CustomerListSummary = {
  /** Paise. */
  totalDue: number;
  customersWithDue: number;
  totalCustomers: number;
};

export type CustomerListResponse = {
  items: ApiCustomer[];
  total: number;
  page: number;
  limit: number;
  summary: CustomerListSummary;
};

export type CustomerListParams = {
  search?: string;
  filter?: CustomerFilter;
  page?: number;
  limit?: number;
};

// Last known copy of each customer, so the ledger can render instantly on open.
const recentCustomers = new Map<string, ApiCustomer>();

function remember(customer: ApiCustomer): ApiCustomer {
  recentCustomers.set(customer.id, customer);
  return customer;
}

export function getCachedCustomer(id: string): ApiCustomer | undefined {
  return recentCustomers.get(id);
}

export function clearCustomerCache(): void {
  recentCustomers.clear();
}

export async function fetchCustomers(params: CustomerListParams): Promise<CustomerListResponse> {
  const response = await apiRequest<CustomerListResponse>('/customers', {
    params: {
      filter: params.filter && params.filter !== 'all' ? params.filter : undefined,
      limit: params.limit,
      page: params.page,
      search: params.search?.trim() || undefined,
    },
  });
  response.items.forEach(remember);
  return response;
}

export async function fetchCustomer(id: string): Promise<ApiCustomer> {
  return remember(await apiRequest<ApiCustomer>(`/customers/${encodeURIComponent(id)}`));
}

/** Asks the customer, by push, to turn on Kaapy credit (the server allows one a day per khata). */
export function remindCustomerCredit(id: string): Promise<{ sent: true }> {
  return apiRequest(`/customers/${encodeURIComponent(id)}/credit-reminder`, { method: 'POST' });
}
