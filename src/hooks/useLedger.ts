import { useCallback, useEffect, useRef, useState } from 'react';

import { onCustomersChanged } from '../api/customerEvents';
import { fetchCustomer, getCachedCustomer } from '../api/customers';
import { friendlyErrorMessage, parseApiError } from '../api/errors';
import { onNotificationUpdated } from '../api/notifications';
import { fetchTransactions, type ApiTransaction } from '../api/transactions';
import { toCustomerSummary, type CustomerSummary } from './useCustomers';

const PAGE_SIZE = 30;

type LedgerState = {
  customer: CustomerSummary | undefined;
  entries: ApiTransaction[];
  nextCursor: string | null;
  status: 'loading' | 'ready' | 'notFound' | 'error';
  error: string | null;
  isRefreshing: boolean;
  isLoadingMore: boolean;
  loadMoreError: string | null;
};

/** One customer of this shop and their ledger entries, newest first (all real data). */
export function useLedger(customerId: string) {
  const [state, setState] = useState<LedgerState>(() => {
    const cached = getCachedCustomer(customerId);
    return {
      customer: cached ? toCustomerSummary(cached) : undefined,
      entries: [],
      error: null,
      isLoadingMore: false,
      isRefreshing: false,
      loadMoreError: null,
      nextCursor: null,
      status: 'loading',
    };
  });
  // Ignores responses from an older load (e.g. a refresh that raced a newer one).
  const generation = useRef(0);
  const loadingMore = useRef(false);

  const load = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const current = ++generation.current;
      loadingMore.current = false;
      if (mode === 'refresh') setState((previous) => ({ ...previous, isRefreshing: true }));

      try {
        const [customer, page] = await Promise.all([
          fetchCustomer(customerId),
          fetchTransactions(customerId, { limit: PAGE_SIZE }),
        ]);
        if (current !== generation.current) return;
        setState({
          // The ledger endpoint's balance is read with the entries, so they agree.
          customer: { ...toCustomerSummary(customer), balance: page.balance },
          entries: page.items,
          error: null,
          isLoadingMore: false,
          isRefreshing: false,
          loadMoreError: null,
          nextCursor: page.nextCursor,
          status: 'ready',
        });
      } catch (error) {
        if (current !== generation.current) return;
        if (parseApiError(error).status === 404) {
          setState((previous) => ({ ...previous, customer: undefined, isRefreshing: false, status: 'notFound' }));
          return;
        }
        const message = friendlyErrorMessage(error, 'ledger.loadEntriesFailed');
        setState((previous) => ({
          ...previous,
          error: message,
          isRefreshing: false,
          // A failed refresh keeps what's already on screen.
          status: previous.status === 'ready' ? 'ready' : 'error',
        }));
      }
    },
    [customerId],
  );

  useEffect(() => {
    load('initial');
  }, [load]);

  // A new entry (or customer change) was saved somewhere: reload.
  useEffect(() => onCustomersChanged(() => load('refresh')), [load]);

  // The backend just returned a new notification state for an entry: patch that row.
  useEffect(
    () =>
      onNotificationUpdated((update) => {
        setState((previous) => {
          if (!previous.entries.some((entry) => entry.id === update.transactionId)) return previous;
          return {
            ...previous,
            entries: previous.entries.map((entry) =>
              entry.id === update.transactionId
                ? { ...entry, notification: { smsDelivered: update.smsDelivered, status: update.status } }
                : entry,
            ),
          };
        });
      }),
    [],
  );

  const loadMore = useCallback(async () => {
    if (!state.nextCursor || loadingMore.current || state.isRefreshing) return;
    loadingMore.current = true;
    const current = generation.current;
    setState((previous) => ({ ...previous, isLoadingMore: true, loadMoreError: null }));

    try {
      const page = await fetchTransactions(customerId, { cursor: state.nextCursor, limit: PAGE_SIZE });
      if (current !== generation.current) return;
      setState((previous) => {
        const seen = new Set(previous.entries.map((entry) => entry.id));
        return {
          ...previous,
          entries: [...previous.entries, ...page.items.filter((entry) => !seen.has(entry.id))],
          isLoadingMore: false,
          nextCursor: page.nextCursor,
        };
      });
    } catch (error) {
      if (current !== generation.current) return;
      setState((previous) => ({
        ...previous,
        isLoadingMore: false,
        loadMoreError: friendlyErrorMessage(error, 'ledger.loadOlderFailed'),
      }));
    } finally {
      if (current === generation.current) loadingMore.current = false;
    }
  }, [customerId, state.isRefreshing, state.nextCursor]);

  const refresh = useCallback(() => load('refresh'), [load]);
  const retry = useCallback(() => {
    setState((previous) => ({ ...previous, error: null, status: 'loading' }));
    load('initial');
  }, [load]);

  return { ...state, hasMore: Boolean(state.nextCursor), loadMore, refresh, retry };
}
