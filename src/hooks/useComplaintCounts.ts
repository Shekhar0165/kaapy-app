import { useCallback, useEffect, useState } from 'react';

import { fetchShopComplaintCounts, onComplaintsChanged } from '../api/complaints';

/**
 * Complaints customers sent the shop that still need an answer: the badge on
 * Profile's Complaints row and the banner on Home. Shops get no push, so it is
 * checked whenever the screen comes into view, and after the shop answers one.
 */
export function useComplaintCounts(navigation: { addListener?: (event: 'focus', listener: () => void) => () => void }): number {
  const [receivedOpen, setReceivedOpen] = useState(0);
  const load = useCallback(() => {
    Promise.resolve()
      .then(fetchShopComplaintCounts)
      .then((counts) => setReceivedOpen(counts.receivedOpen))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    load();
    return navigation.addListener?.('focus', load);
  }, [load, navigation]);
  useEffect(() => onComplaintsChanged(load), [load]);
  return receivedOpen;
}
