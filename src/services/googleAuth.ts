import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { GOOGLE_WEB_CLIENT_ID } from '@env';
import { t } from '../i18n';

GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
console.log('[GoogleAuth] configured', {
  hasWebClientId: Boolean(GOOGLE_WEB_CLIENT_ID),
  webClientIdSuffix: GOOGLE_WEB_CLIENT_ID.slice(-12),
});

export async function signInWithGoogle(): Promise<string> {
  try {
    console.log('[GoogleAuth] checking Play Services');
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    console.log('[GoogleAuth] opening Google sign-in');
    const response = await GoogleSignin.signIn();

    if (!isSuccessResponse(response) || !response.data.idToken) {
      throw new Error(t('login.googleFailed'));
    }

    console.log('[GoogleAuth] ID token received', {
      tokenLength: response.data.idToken.length,
    });
    return response.data.idToken;
  } catch (error: unknown) {
    if (isErrorWithCode(error)) {
      console.error('[GoogleAuth] provider error', { code: error.code });
      switch (error.code) {
        case statusCodes.SIGN_IN_CANCELLED:
          throw new Error(t('login.googleCancelled'));
        case statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
          throw new Error(t('google.noPlayServices'));
        case statusCodes.IN_PROGRESS:
          throw new Error(t('google.inProgress'));
        default:
          throw new Error(t('login.googleFailed'));
      }
    }

    console.error('[GoogleAuth] unexpected error', error);
    throw new Error(t('login.googleFailed'));
  }
}

export async function signOutGoogle(): Promise<void> {
  console.log('[GoogleAuth] signing out');
  await GoogleSignin.signOut();
}