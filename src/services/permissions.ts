import AsyncStorage from '@react-native-async-storage/async-storage';
import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import Contacts from 'react-native-contacts';
import { checkPermission as checkLocationPermission, requestPermission } from 'react-native-nitro-geolocation';

/** Set once the first-launch permissions intro has been finished (or skipped through). */
export const PERMISSIONS_INTRO_KEY = 'permissionsIntroDone';

export type PermissionStepId = 'location' | 'contacts' | 'sms' | 'phone';

/**
 * - granted: allowed (for location, approximate counts).
 * - denied: the system box was shown and the owner said no.
 * - not_shown: the system answered without showing a box (blocked after earlier
 *   denials, or Android 13+ restricted settings for SMS).
 */
export type AskResult = 'granted' | 'denied' | 'not_shown';

/** Faster than any person can read and tap a system dialog. */
const NOT_SHOWN_WITHIN_MS = 500;

const ANDROID_PERMISSIONS: Record<PermissionStepId, Permission[]> = {
  contacts: [PermissionsAndroid.PERMISSIONS.READ_CONTACTS],
  // Fine and coarse together: one system box (Android 12+ offers "Approximate").
  location: [
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
  ],
  phone: [PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE],
  sms: [PermissionsAndroid.PERMISSIONS.SEND_SMS],
};

/** iOS has no SMS sending or SIM listing, so those steps don't exist there. */
export function stepsForPlatform(): PermissionStepId[] {
  if (Platform.OS === 'android') return ['location', 'contacts', 'sms', 'phone'];
  return ['location', 'contacts'];
}

export async function isStepGranted(step: PermissionStepId): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      const checks = await Promise.all(ANDROID_PERMISSIONS[step].map((p) => PermissionsAndroid.check(p)));
      return checks.some(Boolean);
    }
    if (step === 'location') return (await checkLocationPermission()) === 'granted';
    if (step === 'contacts') {
      const status = await Contacts.checkPermission();
      return status === 'authorized' || status === 'limited';
    }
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

  if (step === 'location') {
    // iOS asks only once; after "Don't Allow" only Settings can change it.
    if ((await checkLocationPermission().catch(() => 'undetermined')) === 'denied') return 'not_shown';
    return (await requestPermission()) === 'granted' ? 'granted' : 'denied';
  }
  if (step === 'contacts') {
    if ((await Contacts.checkPermission()) === 'denied') return 'not_shown';
    const status = await Contacts.requestPermission();
    return status === 'authorized' || status === 'limited' ? 'granted' : 'denied';
  }
  return 'denied';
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
