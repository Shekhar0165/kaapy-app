import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Trans, useTranslation } from 'react-i18next';

import { resendVerification } from '../api';
import { parseApiError } from '../api/errors';
import { useAuth } from '../auth';
import { FooterLink, FormScreen } from '../components/FormScreen';
import { FormMessage } from '../components/FormMessage';
import { OtpInput } from '../components/OtpInput';
import { PrimaryButton } from '../components/PrimaryButton';
import { resendCustomerVerification } from '../customer/api';
import { useCustomerSession } from '../customer/CustomerSession';
import type { RootStackParamList } from '../navigation';
import { fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'VerifyGmail'>;

const CODE_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;

/** A translation key (not text) so the message follows a language change. */
type Message = {
  key: string;
  params?: Record<string, unknown>;
  tone: 'error' | 'info';
  showLogin?: boolean;
};

/** What to say for a failed verify call. */
function verifyErrorMessage(error: unknown): Message {
  const { status, code } = parseApiError(error);
  if (status === null) return { key: 'errors.network', tone: 'error' };
  if (code === 'account_exists_password')
    return { key: 'errors.codes.account_exists_password', showLogin: true, tone: 'info' };
  if (code === 'already_verified')
    return {
      key: 'errors.codes.already_verified',
      showLogin: true,
      tone: 'info',
    };
  if (
    code === 'invalid_code' ||
    code === 'code_expired' ||
    code === 'too_many_attempts' ||
    code === 'too_many_requests'
  ) {
    return { key: `errors.codes.${code}`, tone: 'error' };
  }
  return { key: 'verify.failed', tone: 'error' };
}

/**
 * Step 2 of sign-up: the owner types the 6-digit code from their email. The code
 * only ever comes from what the owner types (or the phone's own autofill); a code
 * returned by a dev server is never used. On success the app is logged in and
 * moves on to the shop address step.
 *
 * Also confirms a customer sign-up (`account: 'customer'`): the customer
 * account is created and signed in, and the dashboard opens.
 */
export function VerifyGmailScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const {
    gmail,
    resendInSeconds = RESEND_COOLDOWN_SECONDS,
    fromLogin,
    account = 'shop',
  } = route.params;
  const isCustomer = account === 'customer';
  const shopAuth = useAuth();
  const customerSession = useCustomerSession();
  const verifySignup = isCustomer ? customerSession.verifySignup : shopAuth.verifySignup;
  const resend = isCustomer ? resendCustomerVerification : resendVerification;
  const goToLogin = () => (isCustomer ? navigation.navigate('CustomerLogin') : navigation.navigate('Login'));
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<Message | null>(
    fromLogin ? { key: 'login.notVerified', tone: 'info' } : null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(resendInSeconds);
  const busy = useRef(false);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = setTimeout(() => setSecondsLeft(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  async function handleVerification() {
    if (busy.current) return;
    if (code.length !== CODE_LENGTH) {
      setMessage({ key: 'verify.enterCode', tone: 'error' });
      return;
    }

    busy.current = true;
    setMessage(null);
    setIsSubmitting(true);
    try {
      // On success the shop is logged in and this screen is replaced by the address step.
      await verifySignup(gmail, code);
    } catch (error) {
      busy.current = false;
      setIsSubmitting(false);
      setMessage(verifyErrorMessage(error));
      const { code: errorCode } = parseApiError(error);
      // That code is gone; clear the boxes for the new one.
      if (errorCode === 'too_many_attempts' || errorCode === 'code_expired')
        setCode('');
    }
  }

  async function handleResend() {
    if (secondsLeft > 0 || isResending) return;
    setIsResending(true);
    setMessage(null);
    try {
      await resend(gmail);
      setCode('');
      setSecondsLeft(RESEND_COOLDOWN_SECONDS);
      setMessage({ key: 'verify.resent', tone: 'info' });
    } catch (error) {
      const { status, code: errorCode, body } = parseApiError(error);
      const retryAfter = Number(
        (body as { retryAfterSeconds?: unknown } | null)?.retryAfterSeconds,
      );
      if (errorCode === 'resend_cooldown' && retryAfter > 0) {
        setSecondsLeft(retryAfter);
        setMessage({
          key: 'verify.waitBeforeResend',
          params: { count: retryAfter },
          tone: 'info',
        });
      } else {
        setMessage({
          key:
            status === null
              ? 'errors.network'
              : errorCode === 'too_many_requests'
              ? 'errors.codes.too_many_requests'
              : 'errors.codes.email_send_failed',
          tone: 'error',
        });
      }
    } finally {
      setIsResending(false);
    }
  }

  const canResend = secondsLeft <= 0 && !isResending;

  return (
    <FormScreen
      footer={
        <PrimaryButton
          accessibilityLabel={t('verify.submit')}
          disabled={isSubmitting}
          label={isSubmitting ? t('verify.verifying') : t('verify.submit')}
          onPress={handleVerification}
        />
      }
      onBack={navigation.goBack}
      relaxedSubtitle
      subtitle={
        <Trans
          components={{ bold: <Text style={styles.email} /> }}
          i18nKey="verify.sentTo"
          values={{ email: gmail }}
        />
      }
      title={t('verify.title')}
    >
      <Pressable
        accessibilityLabel={t('verify.editEmail')}
        accessibilityRole="link"
        hitSlop={8}
        onPress={() =>
          isCustomer ? navigation.navigate('CustomerRegister', { email: gmail }) : navigation.navigate('Register', { gmail })
        }
        style={({ pressed }) => [styles.editEmail, pressed && styles.pressed]}
      >
        <Text style={styles.editEmailText}>{t('verify.editEmail')}</Text>
      </Pressable>

      <View style={styles.code}>
        <OtpInput
          accessibilityLabel={t('verify.codeLabel')}
          autoFocus
          length={CODE_LENGTH}
          onChangeText={setCode}
          value={code}
        />
      </View>

      <View style={styles.resendRow}>
        <Text style={styles.resendPrompt}>{t('verify.resendPrompt')}</Text>
        <Pressable
          accessibilityLabel={
            canResend
              ? t('verify.resend')
              : t('verify.resendIn', { seconds: secondsLeft })
          }
          accessibilityRole="button"
          accessibilityState={{ disabled: !canResend }}
          disabled={!canResend}
          hitSlop={8}
          onPress={handleResend}
        >
          <Text
            style={[styles.resendAction, !canResend && styles.resendWaiting]}
          >
            {canResend
              ? t('verify.resend')
              : t('verify.resendIn', { seconds: secondsLeft })}
          </Text>
        </Pressable>
      </View>

      {message ? (
        <FormMessage
          message={t(message.key, message.params)}
          style={styles.message}
          tone={message.tone}
        />
      ) : null}
      {message?.showLogin ? (
        <View style={styles.loginLink}>
          <FooterLink
            action={t('signup.logIn')}
            onPress={goToLogin}
            prompt=""
          />
        </View>
      ) : null}
    </FormScreen>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    email: {
      color: palette.text,
      ...fonts.bold,
    },
    editEmail: {
      alignSelf: 'flex-start',
      justifyContent: 'center',
      marginTop: s(-8),
      minHeight: s(32),
    },
    editEmailText: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(13),
    },
    pressed: {
      opacity: 0.7,
    },
    // Design board .ot: the boxes sit 20 above and below.
    code: {
      marginTop: s(20),
    },
    // Design board: the resend line is small, muted and centred under the boxes.
    resendRow: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: s(6),
      justifyContent: 'center',
      marginTop: s(12),
      minHeight: s(32),
    },
    resendPrompt: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    resendAction: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(13),
    },
    resendWaiting: {
      color: palette.muted,
    },
    message: {
      marginTop: s(12),
    },
    loginLink: {
      marginTop: s(12),
    },
  });
}
