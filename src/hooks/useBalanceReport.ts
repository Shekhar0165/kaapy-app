import { useCallback, useEffect, useRef, useState } from 'react';

import { friendlyErrorMessage } from '../api/errors';
import { fetchBalanceReport, type BalanceReport, type ReportPeriod } from '../api/reports';

type State = {
  report: BalanceReport | null;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  isRefreshing: boolean;
};

/** The shop's Balance report from GET /reports/balance. No background polling. */
export function useBalanceReport(period: ReportPeriod) {
  const [state, setState] = useState<State>({
    error: null,
    isRefreshing: false,
    report: null,
    status: 'loading',
  });
  // Ignores a slow response for a period the owner has already switched away from.
  const generation = useRef(0);

  const load = useCallback(
    async (mode: 'initial' | 'refresh' | 'quiet') => {
      const current = ++generation.current;
      if (mode === 'refresh') setState((previous) => ({ ...previous, isRefreshing: true }));
      if (mode === 'initial') setState((previous) => ({ ...previous, error: null, status: previous.report ? 'ready' : 'loading' }));

      try {
        const report = await fetchBalanceReport(period);
        if (current !== generation.current) return;
        setState({ error: null, isRefreshing: false, report, status: 'ready' });
      } catch (error) {
        if (current !== generation.current) return;
        setState((previous) => ({
          ...previous,
          error: friendlyErrorMessage(error, 'balance.loadFailed'),
          isRefreshing: false,
          // Keep showing the last numbers if a refresh fails.
          status: previous.report ? 'ready' : 'error',
        }));
      }
    },
    [period],
  );

  useEffect(() => {
    load('initial');
  }, [load]);

  return {
    ...state,
    /** Pull to refresh (shows the spinner). */
    refresh: useCallback(() => load('refresh'), [load]),
    /** Silent reload, e.g. when the tab comes into focus. */
    reload: useCallback(() => load('quiet'), [load]),
    retry: useCallback(() => load('initial'), [load]),
  };
}
