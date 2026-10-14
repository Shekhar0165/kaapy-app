import { apiRequest } from './client';

export type ApiCustomer = {
  id: string;
  name: string;
  /** E.164, "+91XXXXXXXXXX". */
  phone: string;
  email: string | null;
  /** Integer paise. Positive: the customer owes the shop. Negative: advance. */
  balance: number;
  lastEntryAt: string | null;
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

/** `phone` may be 10 digits or any +91 format; the backend normalizes it. */
export async function createCustomer(input: {
  name: string;
  phone: string;
  source: 'contacts' | 'manual';
  /** Optional; omit when empty. */
  email?: string;
}): Promise<ApiCustomer> {
  return remember(await apiRequest<ApiCustomer>('/customers', { data: input, method: 'POST' }));
}

/** The existing customer returned with a 409 CUSTOMER_EXISTS response. */
export function existingCustomerFromError(data: unknown): { id: string; name: string } | null {
  const body = data as { code?: unknown; customer?: { id?: unknown; name?: unknown } } | null;
  if (body?.code !== 'CUSTOMER_EXISTS') return null;
  const { id, name } = body.customer ?? {};
  return typeof id === 'string' && typeof name === 'string' ? { id, name } : null;
}
