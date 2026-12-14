import { useCallback, useEffect, useRef, useState } from 'react';

import { onCustomersChanged } from '../api/customerEvents';
import {
  fetchCustomers,
  type ApiCustomer,
  type CustomerFilter,
  type CustomerListSummary,
  type ShopCustomerCredit,
} from '../api/customers';
import { friendlyErrorMessage } from '../api/errors';
import type { AvatarTone } from '../components/Avatar';

export type { CustomerFilter };

export type CustomerSummary = {
  id: string;
  name: string;
  /** E.164, "+91XXXXXXXXXX". */
  phone: string;
  email: string | null;
  /** Uses the Kaapy app: entries reach them as a notification there. */
  hasApp: boolean;
  /** Kaapy credit left (paise), when loaded for one customer. null: no limit (no app). */
  credit?: ShopCustomerCredit | null;
  /** Integer paise. Positive: owes the shop. Negative: advance. */
  balance: number;
  /**
   * What the shop shows (paise): what they owe the shop itself (Kaapy-paid
   * udhaar the shop already withdrew is received), or the advance if negative.
   */
  shopBalance: number;
  /** Kaapy-paid udhaar on this khata the shop already withdrew (paise). */
  receivedFromKaapy: number;
  lastActivity: Date | null;
  tone: AvatarTone;
};

const PAGE_SIZE = 30;

/** Stable avatar colour per customer, the same in the list and the ledger. */
export function toneFor(id: string): AvatarTone {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) % 1000003;
  return hash % 2 === 0 ? 'accent' : 'teal';
}

/** The balance a shop shows: an advance as is, otherwise only what is still due to the shop itself. */
export function shopBalanceOf(balance: number, shopDue: number | undefined): number {
  return balance < 0 || shopDue === undefined ? balance : shopDue;
}

export function toCustomerSummary(customer: ApiCustomer): CustomerSummary {
  return {
    balance: customer.balance,
    credit: customer.credit,
    receivedFromKaapy: customer.receivedFromKaapy ?? 0,
    shopBalance: shopBalanceOf(customer.balance, customer.shopDue),
    email: customer.email ?? null,
    hasApp: customer.hasApp === true,
    id: customer.id,
    lastActivity: customer.lastEntryAt ? new Date(customer.lastEntryAt) : null,
    name: customer.name,
    phone: customer.phone,
    tone: toneFor(customer.id),
  };
}

type ListState = {
  customers: CustomerSummary[];
  summary: CustomerListSummary | null;
  total: number;
  page: number;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  isRefreshing: boolean;
  isLoadingMore: boolean;
  loadMoreError: string | null;
};

const INITIAL: ListState = {
  customers: [],
  error: null,
  isLoadingMore: false,
  isRefreshing: false,
  loadMoreError: null,
  page: 0,
  status: 'loading',
  summary: null,
  total: 0,
};

/**
 * The shop's customers from GET /customers, paged for infinite scroll.
 * `search` should already be debounced by the caller.
 */
export function useCustomers({ search = '', filter = 'all' }: { search?: string; filter?: CustomerFilter } = {}) {
  const [state, setState] = useState<ListState>(INITIAL);
  // Ignores responses from superseded requests (older search text, older filter).
  const generation = useRef(0);
  const loadingMore = useRef(false);

  const loadFirstPage = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const current = ++generation.current;
      loadingMore.current = false;
      setState((previous) =>
        mode === 'initial'
          ? { ...INITIAL, summary: previous.summary }
          : { ...previous, error: null, isRefreshing: true },
      );

      try {
        const response = await fetchCustomers({ filter, limit: PAGE_SIZE, page: 1, search });
        if (current !== generation.current) return;
        setState({
          ...INITIAL,
          customers: response.items.map(toCustomerSummary),
          page: 1,
          status: 'ready',
          summary: response.summary,
          total: response.total,
        });
      } catch (error) {
        if (current !== generation.current) return;
        const message = friendlyErrorMessage(error, 'home.loadFailed');
        setState((previous) => ({
          ...previous,
          error: message,
          isRefreshing: false,
          // Keep showing what we had if a refresh fails.
          status: previous.status === 'ready' && mode === 'refresh' ? 'ready' : 'error',
        }));
      }
    },
    [filter, search],
  );

  useEffect(() => {
    loadFirstPage('initial');
  }, [loadFirstPage]);

  useEffect(() => onCustomersChanged(() => loadFirstPage('refresh')), [loadFirstPage]);

  const hasMore = state.status === 'ready' && state.customers.length < state.total;

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore.current || state.isRefreshing) return;
    loadingMore.current = true;
    const current = generation.current;
    const nextPage = state.page + 1;
    setState((previous) => ({ ...previous, isLoadingMore: true, loadMoreError: null }));

    try {
      const response = await fetchCustomers({ filter, limit: PAGE_SIZE, page: nextPage, search });
      if (current !== generation.current) return;
      setState((previous) => {
        // Skip rows that shifted onto this page since the first load.
        const seen = new Set(previous.customers.map((customer) => customer.id));
        const fresh = response.items.filter((item) => !seen.has(item.id)).map(toCustomerSummary);
        return {
          ...previous,
          customers: [...previous.customers, ...fresh],
          isLoadingMore: false,
          page: nextPage,
          summary: response.summary,
          total: response.total,
        };
      });
    } catch (error) {
      if (current !== generation.current) return;
      setState((previous) => ({
        ...previous,
        isLoadingMore: false,
        loadMoreError: friendlyErrorMessage(error, 'home.loadMoreFailed'),
      }));
    } finally {
      if (current === generation.current) loadingMore.current = false;
    }
  }, [filter, hasMore, search, state.isRefreshing, state.page]);

  const refresh = useCallback(() => loadFirstPage('refresh'), [loadFirstPage]);
  const retry = useCallback(() => loadFirstPage('initial'), [loadFirstPage]);

  return { ...state, hasMore, loadMore, refresh, retry };
}
