import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, PermissionsAndroid, Platform } from 'react-native';
import { t } from '../i18n';

const BLOCKED_KEY = '@kaapy/sms-permission-blocked';
let askedThisSession = false;

/**
 * Makes sure Kaapy may send SMS (SEND_SMS) and see which SIMs exist
 * (READ_PHONE_STATE) before an entry is saved. Asks at most once per app
 * session, never again after "Don't ask again" on SEND_SMS, never on iOS.
 * Returns whether SMS can be sent; saving goes ahead either way (a refusal
 * just means the backend tries email). Without READ_PHONE_STATE, sending still
 * works through the phone's default SMS SIM.
 */
export async function ensureSmsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;

  const { SEND_SMS, READ_PHONE_STATE } = PermissionsAndroid.PERMISSIONS;
  const [canSend, canListSims] = await Promise.all([
    PermissionsAndroid.check(SEND_SMS),
    PermissionsAndroid.check(READ_PHONE_STATE),
  ]);
  if (canSend && canListSims) return true;
  if (askedThisSession) return canSend;
  if ((await AsyncStorage.getItem(BLOCKED_KEY).catch(() => null)) === 'yes') return canSend;
  askedThisSession = true;

  const agreed = await new Promise<boolean>((resolve) => {
    Alert.alert(
      t('sms.askTitle'),
      t('sms.askText'),
      [
        { onPress: () => resolve(false), style: 'cancel', text: t('common.notNow') },
        { onPress: () => resolve(true), text: t('common.continue') },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
  if (!agreed) return canSend;

  const missing: (typeof SEND_SMS | typeof READ_PHONE_STATE)[] = [];
  if (!canSend) missing.push(SEND_SMS);
  if (!canListSims) missing.push(READ_PHONE_STATE);
  const results = await PermissionsAndroid.requestMultiple(missing);
  if (results[SEND_SMS] === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
    await AsyncStorage.setItem(BLOCKED_KEY, 'yes').catch(() => undefined);
  }
  return canSend || results[SEND_SMS] === PermissionsAndroid.RESULTS.GRANTED;
}

/** Test hook. */
export function resetSmsPermissionForTests(): void {
  askedThisSession = false;
}
