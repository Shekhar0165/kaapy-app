import AsyncStorage from '@react-native-async-storage/async-storage';
import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import { checkPermission as checkLocationPermission, requestPermission } from 'react-native-nitro-geolocation';

/** Set once the first-launch permissions intro has been finished (or skipped through). */
export const PERMISSIONS_INTRO_KEY = 'permissionsIntroDone';

export type PermissionStepId = 'location';

/**
 * - granted: allowed (for location, approximate counts).
 * - denied: the system box was shown and the owner said no.
 * - not_shown: the system answered without showing a box (blocked after earlier
 *   denials).
 */
export type AskResult = 'granted' | 'denied' | 'not_shown';

/** Faster than any person can read and tap a system dialog. */
const NOT_SHOWN_WITHIN_MS = 500;

const ANDROID_PERMISSIONS: Record<PermissionStepId, Permission[]> = {
  // Fine and coarse together: one system box (Android 12+ offers "Approximate").
  location: [
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
  ],
};

/** The same steps on Android and iOS. */
export function stepsForPlatform(): PermissionStepId[] {
  return ['location'];
}

export async function isStepGranted(step: PermissionStepId): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      const checks = await Promise.all(ANDROID_PERMISSIONS[step].map((p) => PermissionsAndroid.check(p)));
      return checks.some(Boolean);
    }
    return (await checkLocationPermission()) === 'granted';
  } catch {
    // Treat as not granted; the step stays and Allow will ask.
  }
  return false;
}

/** Shows only this step's system box (location's two permissions together). */
export async function askStep(step: PermissionStepId): Promise<AskResult> {
  if (Platform.OS === 'android') {
    const startedAt = Date.now();
    const results = await PermissionsAndroid.requestMultiple(ANDROID_PERMISSIONS[step]);
    const granted = Object.values(results).some((r) => r === PermissionsAndroid.RESULTS.GRANTED);
    if (granted) return 'granted';
    return Date.now() - startedAt < NOT_SHOWN_WITHIN_MS ? 'not_shown' : 'denied';
  }

  // iOS asks only once; after "Don't Allow" only Settings can change it.
  if ((await checkLocationPermission().catch(() => 'undetermined')) === 'denied') return 'not_shown';
  return (await requestPermission()) === 'granted' ? 'granted' : 'denied';
}

export async function isPermissionsIntroDone(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(PERMISSIONS_INTRO_KEY)) === 'yes';
  } catch {
    // Storage broken: don't trap the owner in the intro.
    return true;
  }
}

export async function markPermissionsIntroDone(): Promise<void> {
  await AsyncStorage.setItem(PERMISSIONS_INTRO_KEY, 'yes').catch(() => undefined);
}
