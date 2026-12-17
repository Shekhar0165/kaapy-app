import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { parseApiError } from '../../api/errors';
import { FormScreen } from '../../components/FormScreen';
import { FormInput } from '../../components/FormInput';
import { FormMessage } from '../../components/FormMessage';
import { OtpInput } from '../../components/OtpInput';
import { PrimaryButton } from '../../components/PrimaryButton';
import { useToast } from '../../components/Toast';
import { confirmTestPhoneCode, startTestPhoneCode, verifyCustomerPhone } from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import { t as translate } from '../../i18n';
import type { RootStackParamList } from '../../navigation';
import {
  firebaseErrorCode,
  isFirebaseAvailable,
  signOutFirebase,
  startPhoneSignIn,
  type PhoneConfirmation,
} from '../../services/firebase';
import { fonts, palette } from '../../theme/theme';
import { useScale } from '../../theme/useScale';
import { formatPhone } from '../../utils/format';
import { isValidIndianMobile, toIndianMobile } from '../../utils/phone';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerPhone'>;

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

/** A translated message for a failed send or check. Never shows Firebase's own English text. */
function phoneErrorMessage(error: unknown, stage: 'send' | 'verify'): string {
  const firebaseCode = firebaseErrorCode(error);
  switch (firebaseCode) {
    case 'auth/invalid-verification-code':
      return translate('customerLogin.wrongCode');
    case 'auth/code-expired':
    case 'auth/session-expired':
      return translate('customerLogin.codeExpired');
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded':
      return translate('customerLogin.tooMany');
    case 'auth/invalid-phone-number':
      return translate('customerPhone.phoneInvalid');
    case 'auth/network-request-failed':
      return translate('errors.network');
    default:
      break;
  }
  const api = parseApiError(error);
  if (api.code === 'phone_verification_unavailable') return translate('customerPhone.unavailable');
  if (api.code === 'unsupported_phone') return translate('customerPhone.phoneInvalid');
  if (api.code === 'phone_in_use') return translate('errors.codes.phone_in_use');
  if (api.code === 'invalid_code') return translate('customerLogin.wrongCode');
  if (api.code === 'code_expired' || api.code === 'too_many_attempts') return translate('customerLogin.codeExpired');
  if (api.status === null && !firebaseCode && stage === 'verify') return translate('errors.network');
  if (api.status !== null && api.status >= 500) return translate('errors.server');
  return stage === 'send' ? translate('customerPhone.sendFailed') : translate('customerLogin.wrongCode');
}

/**
 * Adds (or changes) the customer's mobile number. Firebase sends a one-time
 * code by SMS (from Google, not from this phone: no SMS permission needed);
 * only a number proved that way is saved, and it links every shop's khata
 * saved under it.
 *
 * Without Firebase in the app, the server's test mode is used instead (when
 * it has CUSTOMER_PHONE_TEST_OTP set): no SMS, the fixed test code confirms.
 */
export function CustomerPhoneScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { markDataChanged } = useCustomerSession();
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const confirmation = useRef<PhoneConfirmation | null>(null);
  /** Firebase in the app sends real SMS codes; otherwise the server's test mode is tried. */
  const useFirebase = isFirebaseAvailable();
  const isChange = route.params?.change === true;

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = setTimeout(() => setSecondsLeft((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const national = toIndianMobile(phone);
  const e164 = national ? `+91${national}` : null;

  async function sendCode() {
    setError(null);
    if (!e164 || !national || !isValidIndianMobile(national)) {
      setPhoneError(t('customerPhone.phoneInvalid'));
      return;
    }
    setPhoneError(undefined);
    setIsBusy(true);
    try {
      confirmation.current = null;
      if (useFirebase) {
        try {
          confirmation.current = await startPhoneSignIn(e164);
        } catch (firebaseError) {
          const firebaseCode = firebaseErrorCode(firebaseError);
          console.warn('[CustomerPhone] Firebase could not send the SMS code:', firebaseCode, firebaseError);
          // A bad number or too many tries is the customer's to fix; anything else (app not
          // authorised in Firebase, no Play services, quota) tries the server's master/test code.
          if (firebaseCode === 'auth/invalid-phone-number' || firebaseCode === 'auth/too-many-requests') {
            throw firebaseError;
          }
          try {
            await startTestPhoneCode(e164);
          } catch {
            throw firebaseError;
          }
        }
      } else {
        await startTestPhoneCode(e164);
      }
      setCode('');
      setStep('code');
      setSecondsLeft(RESEND_SECONDS);
    } catch (sendError) {
      setError(phoneErrorMessage(sendError, 'send'));
    } finally {
      setIsBusy(false);
    }
  }

  async function verify(entered = code) {
    if (entered.length !== CODE_LENGTH || isBusy || !e164) return;
    setError(null);
    setIsBusy(true);
    try {
      if (confirmation.current) {
        let idToken: string;
        try {
          idToken = await confirmation.current.confirm(entered);
        } catch (firebaseError) {
          // Not the SMS code: it may be the server's MASTER_OTP (testing). If the
          // server has none, show Firebase's own error.
          if (firebaseErrorCode(firebaseError) !== 'auth/invalid-verification-code') throw firebaseError;
          try {
            await startTestPhoneCode(e164);
            await confirmTestPhoneCode(e164, entered);
          } catch {
            throw firebaseError;
          }
          markDataChanged();
          showToast(t('customerPhone.saved'));
          navigation.goBack();
          return;
        }
        await verifyCustomerPhone(idToken);
        // The Firebase sign-in only proved the number; Kaapy keeps its own session.
        await signOutFirebase().catch(() => undefined);
      } else {
        await confirmTestPhoneCode(e164, entered);
      }
      markDataChanged();
      showToast(t('customerPhone.saved'));
      navigation.goBack();
    } catch (verifyError) {
      setError(phoneErrorMessage(verifyError, 'verify'));
      setIsBusy(false);
    }
  }

  if (step === 'code' && e164) {
    return (
      <FormScreen
        onBack={() => {
          setStep('phone');
          setError(null);
        }}
        footer={
          <PrimaryButton
            disabled={code.length !== CODE_LENGTH || isBusy}
            label={isBusy ? t('common.loading') : t('customerLogin.verify')}
            onPress={() => verify()}
          />
        }
        subtitle={t('customerPhone.codeSubtitle', { phone: formatPhone(e164) })}
        title={t('customerLogin.codeTitle')}
      >
        <View style={{ gap: s(12), marginTop: s(6) }}>
          <OtpInput
            accessibilityLabel={t('customerLogin.codeLabel')}
            autoFocus
            length={CODE_LENGTH}
            onChangeText={(next) => {
              setCode(next);
              if (next.length === CODE_LENGTH) verify(next);
            }}
            value={code}
          />
          {error ? <FormMessage message={error} /> : null}
          <Text
            accessibilityRole="button"
            accessibilityState={{ disabled: secondsLeft > 0 || isBusy }}
            onPress={secondsLeft > 0 || isBusy ? undefined : sendCode}
            style={[styles.link, { fontSize: s.font(14), paddingVertical: s(8) }, secondsLeft > 0 ? styles.linkDisabled : null]}
          >
            {secondsLeft > 0 ? t('customerLogin.resendIn', { seconds: secondsLeft }) : t('customerLogin.resend')}
          </Text>
        </View>
      </FormScreen>
    );
  }

  return (
    <FormScreen
      footer={
        <PrimaryButton
          disabled={isBusy || phone.trim().length === 0}
          label={isBusy ? t('common.loading') : t('customerPhone.sendCode')}
          onPress={sendCode}
        />
      }
      onBack={navigation.goBack}
      subtitle={t('customerPhone.subtitle')}
      title={isChange ? t('customerPhone.changeTitle') : t('customerPhone.title')}
    >
      <View style={{ gap: s(12) }}>
        <FormInput
          autoComplete="tel"
          autoFocus
          error={phoneError}
          keyboardType="phone-pad"
          label={t('customerPhone.phoneLabel')}
          maxLength={16}
          onChangeText={(text) => {
            setPhone(text);
            setPhoneError(undefined);
          }}
          onSubmitEditing={sendCode}
          placeholder="98765 43210"
          prefix="+91"
          textContentType="telephoneNumber"
          value={phone}
        />
        {error ? <FormMessage message={error} /> : null}
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  link: {
    color: palette.accent,
    ...fonts.bold,
    textAlign: 'center',
  },
  linkDisabled: {
    color: palette.muted,
  },
});
