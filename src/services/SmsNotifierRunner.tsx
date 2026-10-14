import { useEffect } from 'react';
import { AppState } from 'react-native';

import { flushPendingReports, startDeliveryReports } from './smsNotifier';

const FLUSH_INTERVAL_MS = 60_000;

/**
 * Mounted while logged in. Reports SMS results that couldn't be reported
 * earlier (offline, or the app was killed mid-send): at start, when the app
 * comes back to the foreground, and every minute while it's open. Renders nothing.
 */
export function SmsNotifierRunner() {
  useEffect(() => {
    flushPendingReports();
    const stopDelivery = startDeliveryReports();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') flushPendingReports();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') flushPendingReports();
    }, FLUSH_INTERVAL_MS);

    return () => {
      stopDelivery();
      appState.remove();
      clearInterval(timer);
    };
  }, []);

  return null;
}
