import { PermissionsAndroid, Platform } from 'react-native';
import { getApps } from '@react-native-firebase/app';
import {
  getAuth,
  signInWithPhoneNumber,
  signOut,
  type User,
} from '@react-native-firebase/auth';
import {
  AuthorizationStatus,
  getInitialNotification,
  getMessaging,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  requestPermission,
  setBackgroundMessageHandler,
  type RemoteMessage,
} from '@react-native-firebase/messaging';

/**
 * Firebase is set up only once android/app/google-services.json is added
 * (see FIREBASE_SETUP.md). Until then customer sign-in and push notifications
 * are off and everything else works as before.
 */
export function isFirebaseAvailable(): boolean {
  try {
    return getApps().length > 0;
  } catch {
    return false;
  }
}

export type PhoneConfirmation = {
  /** Checks the 6-digit code Firebase sent by SMS; resolves with a Firebase ID token. */
  confirm: (code: string) => Promise<string>;
};

/**
 * Starts phone sign-in: Firebase itself sends the code by SMS (Kaapy needs no
 * SMS permission). On Android the code may also be read automatically by
 * Google Play services, in which case `onAutoVerified` gets the ID token.
 */
export async function startPhoneSignIn(e164Phone: string): Promise<PhoneConfirmation> {
  const auth = getAuth();
  const confirmation = await signInWithPhoneNumber(auth, e164Phone);
  return {
    confirm: async (code: string) => {
      const credential = await confirmation.confirm(code);
      const user: User | null = credential?.user ?? auth.currentUser;
      if (!user) throw new Error('phone_sign_in_failed');
      return user.getIdToken(true);
    },
  };
}

/** Kaapy keeps its own session; the Firebase sign-in is only needed to prove the phone number. */
export async function signOutFirebase(): Promise<void> {
  if (!isFirebaseAvailable()) return;
  const auth = getAuth();
  if (auth.currentUser) await signOut(auth);
}

/** Firebase error codes for phone sign-in, e.g. "auth/invalid-verification-code". */
export function firebaseErrorCode(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

// ---- Push notifications ----------------------------------------------------

export type KhataPush = {
  /** '' for Kaapy credit pushes (monthly interest, a cash-out), which aren't about one khata. */
  khataId: string;
  /** Complaint pushes (the shop or Kaapy replied, or changed its status): CP-XXXX-XXXX. */
  complaintRef?: string;
  shopId: string;
  notificationId: string;
  title: string | null;
  body: string | null;
};

function toKhataPush(message: RemoteMessage | null): KhataPush | null {
  const data = message?.data;
  // ledger_entry: a shop added an entry; khata_opened: a shop accepted a khata request;
  // credit_interest: the monthly 2%; kaapy_debt: a shop cashed out and the customer owes Kaapy;
  // credit_reminder: a shop asks the customer to turn on Kaapy credit;
  // complaint: the shop or Kaapy answered one of the customer's complaints.
  if (!data) return null;
  if (data.kind === 'complaint') {
    if (typeof data.complaintRef !== 'string' || !data.complaintRef) return null;
    return {
      body: message?.notification?.body ?? null,
      complaintRef: data.complaintRef,
      khataId: '',
      notificationId: '',
      shopId: '',
      title: message?.notification?.title ?? null,
    };
  }
  const isCredit = data.kind === 'credit_interest' || data.kind === 'kaapy_debt' || data.kind === 'credit_reminder';
  const isKhata = (data.kind === 'ledger_entry' || data.kind === 'khata_opened') && typeof data.khataId === 'string';
  if (!isCredit && !isKhata) return null;
  return {
    body: message?.notification?.body ?? null,
    khataId: isKhata ? (data.khataId as string) : '',
    notificationId: typeof data.notificationId === 'string' ? data.notificationId : '',
    shopId: typeof data.shopId === 'string' ? data.shopId : '',
    title: message?.notification?.title ?? null,
  };
}

/**
 * Asks to show notifications (Android 13+ shows the system dialog once) and
 * returns this phone's FCM token, or null when Firebase is off or the
 * customer said no.
 */
export async function getPushToken(): Promise<string | null> {
  if (!isFirebaseAvailable()) return null;
  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      if (result !== PermissionsAndroid.RESULTS.GRANTED) return null;
    } else if (Platform.OS === 'ios') {
      const status = await requestPermission(getMessaging());
      if (status !== AuthorizationStatus.AUTHORIZED && status !== AuthorizationStatus.PROVISIONAL) return null;
    }
    return await getToken(getMessaging());
  } catch {
    return null;
  }
}

/** A new FCM token for this phone (Firebase rotates them now and then). */
export function subscribeTokenRefresh(listener: (token: string) => void): () => void {
  if (!isFirebaseAvailable()) return () => undefined;
  return onTokenRefresh(getMessaging(), listener);
}

/** A khata push that arrived while the app was open (Android shows nothing by itself then). */
export function subscribeForegroundPush(listener: (push: KhataPush) => void): () => void {
  if (!isFirebaseAvailable()) return () => undefined;
  return onMessage(getMessaging(), (message) => {
    const push = toKhataPush(message);
    if (push) listener(push);
  });
}

/** The customer tapped a khata notification while the app was in the background. */
export function subscribePushOpened(listener: (push: KhataPush) => void): () => void {
  if (!isFirebaseAvailable()) return () => undefined;
  return onNotificationOpenedApp(getMessaging(), (message) => {
    const push = toKhataPush(message);
    if (push) listener(push);
  });
}

/** The khata notification that launched the app from closed, if any. */
export async function getLaunchPush(): Promise<KhataPush | null> {
  if (!isFirebaseAvailable()) return null;
  try {
    return toKhataPush(await getInitialNotification(getMessaging()));
  } catch {
    return null;
  }
}

/** Must run at startup (index.js), outside React, or Firebase warns on every background push. */
export function registerBackgroundPushHandler(): void {
  if (!isFirebaseAvailable()) return;
  setBackgroundMessageHandler(getMessaging(), async () => undefined);
}
