import axios from 'axios';
import { PermissionsAndroid, Platform } from 'react-native';
import {
  getAccuracyAuthorization,
  getLastKnownPositionAsync,
  getPermissionDetails,
  hasServicesEnabled,
  LocationErrorCodes,
  requestLocationSettings,
  requestPermission,
  setConfiguration,
  unwatch,
  watchPosition,
  type GeolocationResponse,
} from 'react-native-nitro-geolocation';

import type { Coordinates } from '../api/shop';
import { logLocation } from './locationLog';

export type LocationErrorCode =
  /** The owner said no; asking again is possible (Retry). */
  | 'permission_denied'
  /** Denied for good (or restricted); only the Settings app can fix it. */
  | 'permission_blocked'
  /** Phone location is off and the owner did not turn it on. */
  | 'gps_off'
  /** No position within the time limit. */
  | 'timeout'
  /** We have a position but no address for it (lookup failed or empty). */
  | 'geocode_failed'
  /** We have a position but could not reach the Kaapy server. */
  | 'network_error';

export class LocationError extends Error {
  constructor(readonly code: LocationErrorCode) {
    super(`Location failed: ${code}`);
    this.name = 'LocationError';
  }
}

export type LocationFix = {
  coords: Coordinates;
  /** Radius in metres (68% confidence). */
  accuracyM: number;
  /** Only approximate location is allowed (Android 12+ choice, or iOS reduced accuracy). */
  approximate: boolean;
  provider: string;
};

/** Give up after this long and use the best fix so far (if any). */
export const FIX_TIMEOUT_MS = 20000;
/** A cached fix younger than this is good enough to start with. */
export const LAST_KNOWN_MAX_AGE_MS = 2 * 60 * 1000;
/** Fixes less accurate than this make us keep listening until the timeout. */
export const GOOD_ACCURACY_M = 200;

let isConfigured = false;

function configureOnce() {
  if (isConfigured) return;
  // 'auto' uses Google Play services' fused provider when the phone has it, and the
  // plain Android LocationManager on phones without Play services.
  setConfiguration({ authorizationLevel: 'whenInUse', locationProvider: 'auto' });
  isConfigured = true;
}

type PermissionResult = { granted: true; approximate: boolean } | { granted: false; blocked: boolean };

/** Fine and coarse location together, in one system dialog. */
async function askForPermission(): Promise<PermissionResult> {
  if (Platform.OS === 'android') {
    const { ACCESS_FINE_LOCATION: FINE, ACCESS_COARSE_LOCATION: COARSE } =
      PermissionsAndroid.PERMISSIONS;
    if (await PermissionsAndroid.check(FINE)) return { approximate: false, granted: true };
    const results = await PermissionsAndroid.requestMultiple([FINE, COARSE]);
    const { GRANTED, NEVER_ASK_AGAIN } = PermissionsAndroid.RESULTS;
    if (results[FINE] === GRANTED) return { approximate: false, granted: true };
    // Android 12+: the owner picked "Approximate". It still works, just less exactly.
    if (results[COARSE] === GRANTED) return { approximate: true, granted: true };
    const blocked = results[FINE] === NEVER_ASK_AGAIN || results[COARSE] === NEVER_ASK_AGAIN;
    return { blocked, granted: false };
  }

  const status = await requestPermission();
  if (status === 'granted') {
    const accuracy = await getAccuracyAuthorization().catch(() => 'full' as const);
    return { approximate: accuracy === 'reduced', granted: true };
  }
  const details = await getPermissionDetails().catch(() => null);
  const blocked =
    status === 'restricted' ||
    details?.canAskAgain === false ||
    details?.settingsGuidance === 'reviewSettings' ||
    details?.settingsGuidance === 'managedRestriction';
  return { blocked, granted: false };
}

/**
 * Makes sure phone location is on. On Android this shows the Google Play services
 * "Turn on location" dialog when needed, so the owner never has to leave the app.
 */
async function ensureLocationOn(approximate: boolean): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      const { outcome } = await requestLocationSettings({
        accuracy: { android: approximate ? 'balanced' : 'high' },
        alwaysShow: true,
      });
      logLocation('settings', { outcome });
      if (outcome === 'satisfied') return;
      if (outcome === 'cancelled') throw new LocationError('gps_off');
      // 'unavailable' (no Play services) or 'activityMissing': fall back to a plain check.
    } catch (error) {
      if (error instanceof LocationError) throw error;
      logLocation('settings', { outcome: 'error' });
    }
  }
  if (!(await hasServicesEnabled().catch(() => true))) throw new LocationError('gps_off');
}

function toFix(position: GeolocationResponse, approximate: boolean): LocationFix {
  return {
    accuracyM: position.coords.accuracy,
    approximate,
    coords: { lat: position.coords.latitude, lng: position.coords.longitude },
    provider: position.provider ?? 'unknown',
  };
}

async function recentLastKnown(): Promise<GeolocationResponse | undefined> {
  try {
    const cached = await getLastKnownPositionAsync({ maximumAge: LAST_KNOWN_MAX_AGE_MS });
    if (cached && Date.now() - cached.timestamp < LAST_KNOWN_MAX_AGE_MS) return cached;
  } catch {
    // No usable cached fix.
  }
  return undefined;
}

/**
 * Listens for fixes until one is within GOOD_ACCURACY_M (or any fix when only
 * approximate location is allowed), or until the deadline, then settles with
 * the most accurate fix seen. No fix at all by the deadline is a timeout.
 */
function waitForBestFix(
  startedAt: number,
  approximate: boolean,
  initial: GeolocationResponse | undefined,
): Promise<GeolocationResponse> {
  return new Promise((resolve, reject) => {
    let best = initial;
    let token: string | null = null;
    let settled = false;

    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (token) unwatch(token);
      finish();
    };

    const timer = setTimeout(
      () => {
        const found = best;
        if (found) settle(() => resolve(found));
        else settle(() => reject(new LocationError('timeout')));
      },
      Math.max(0, FIX_TIMEOUT_MS - (Date.now() - startedAt)),
    );

    try {
      token = watchPosition(
        (position) => {
          if (!best || position.coords.accuracy < best.coords.accuracy) best = position;
          logLocation('fix', {
            accuracyM: position.coords.accuracy,
            elapsedMs: Date.now() - startedAt,
            provider: position.provider ?? 'unknown',
          });
          const current = best;
          if (approximate || current.coords.accuracy <= GOOD_ACCURACY_M) {
            settle(() => resolve(current));
          }
        },
        (error) => {
          logLocation('fix_error', { code: error.code, elapsedMs: Date.now() - startedAt });
          if (error.code === LocationErrorCodes.PERMISSION_DENIED) {
            settle(() => reject(new LocationError('permission_denied')));
          } else if (error.code === LocationErrorCodes.SETTINGS_NOT_SATISFIED) {
            settle(() => reject(new LocationError('gps_off')));
          }
          // Anything else: keep listening until the deadline.
        },
        {
          accuracy: { android: approximate ? 'balanced' : 'high', ios: 'best' },
          distanceFilter: 0,
          fastestInterval: 500,
          interval: 1000,
        },
      );
      if (settled) unwatch(token);
    } catch {
      settle(() => reject(new LocationError('timeout')));
    }
  });
}

/**
 * One-time location for the shop address, only when the owner taps the button.
 * Never runs in the background and never keeps listening after it settles.
 * Rejects with a LocationError.
 */
export async function getCurrentLocation(): Promise<LocationFix> {
  configureOnce();
  const requestedAt = Date.now();

  const permission = await askForPermission();
  if (!permission.granted) {
    const code = permission.blocked ? 'permission_blocked' : 'permission_denied';
    logLocation('error', { code, elapsedMs: Date.now() - requestedAt });
    throw new LocationError(code);
  }
  const { approximate } = permission;

  try {
    await ensureLocationOn(approximate);
  } catch (error) {
    logLocation('error', { code: 'gps_off', elapsedMs: Date.now() - requestedAt });
    throw error;
  }

  // The 20 seconds start after any dialogs, so time spent reading them doesn't count.
  const startedAt = Date.now();
  logLocation('start', { approximate });

  const cached = await recentLastKnown();
  if (cached && (approximate || cached.coords.accuracy <= GOOD_ACCURACY_M)) {
    const fix = toFix(cached, approximate);
    logLocation('done', {
      accuracyM: fix.accuracyM,
      elapsedMs: Date.now() - startedAt,
      outcome: 'last_known',
      provider: fix.provider,
    });
    return fix;
  }

  try {
    const position = await waitForBestFix(startedAt, approximate, cached);
    const fix = toFix(position, approximate);
    logLocation('done', {
      accuracyM: fix.accuracyM,
      elapsedMs: Date.now() - startedAt,
      outcome: 'fresh',
      provider: fix.provider,
    });
    return fix;
  } catch (error) {
    const code = error instanceof LocationError ? error.code : 'timeout';
    logLocation('error', { code, elapsedMs: Date.now() - startedAt });
    throw error instanceof LocationError ? error : new LocationError('timeout');
  }
}

/** Address lookup failures: no answer from our server vs. no address found. */
export function geocodeErrorCode(error: unknown): 'network_error' | 'geocode_failed' {
  if (axios.isAxiosError(error) && !error.response) return 'network_error';
  return 'geocode_failed';
}

/** "25 m", "1.5 km" */
export function formatAccuracy(
  metres: number,
  units: { meters: (value: number) => string; kilometers: (value: string) => string },
): string {
  if (metres < 1000) return units.meters(Math.max(1, Math.round(metres)));
  const km = metres / 1000;
  return units.kilometers(km < 10 ? km.toFixed(1).replace(/\.0$/, '') : String(Math.round(km)));
}
