import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { friendlyErrorMessage } from '../api/errors';
import { fetchMyShop, type Shop } from '../api/shop';

type ShopStatus = 'loading' | 'ready' | 'error';

type ShopContextValue = {
  shop: Shop | null;
  status: ShopStatus;
  /** Last load error; kept alongside stale data after a failed refresh. */
  error: string | null;
  isRefreshing: boolean;
  refresh: () => Promise<void>;
  /** Replace the cached shop with a server response (after a save). */
  setShop: (shop: Shop) => void;
};

const ShopContext = createContext<ShopContextValue | null>(null);

/** Holds the logged-in shop. Mounted only while authenticated, so logout drops it. */
export function ShopProvider({ children }: { children: ReactNode }) {
  const [shop, setShopState] = useState<Shop | null>(null);
  const [status, setStatus] = useState<ShopStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const loaded = await fetchMyShop();
      setShopState(loaded);
      setError(null);
      setStatus('ready');
    } catch (loadError) {
      setError(friendlyErrorMessage(loadError, 'profile.loadFailed'));
      // Keep showing stale data if we have it.
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await load();
    } finally {
      setIsRefreshing(false);
    }
  }, [load]);

  const setShop = useCallback((updated: Shop) => {
    setShopState(updated);
    setError(null);
    setStatus('ready');
  }, []);

  const value = useMemo(
    () => ({ error, isRefreshing, refresh, setShop, shop, status }),
    [error, isRefreshing, refresh, setShop, shop, status],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop(): ShopContextValue {
  const context = useContext(ShopContext);
  if (!context) {
    throw new Error('useShop must be used inside ShopProvider');
  }
  return context;
}

/** For display-only consumers that may render outside the provider (e.g. tests). */
export function useOptionalShop(): ShopContextValue | null {
  return useContext(ShopContext);
}
