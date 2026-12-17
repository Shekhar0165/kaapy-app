import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import axios from 'axios';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { register } from '../api';
import { parseApiError } from '../api/errors';
import { useAuth } from '../auth';
import { FooterLink, FormScreen } from '../components/FormScreen';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { GoogleLogo } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import type { RootStackParamList } from '../navigation';
import { signInWithGoogle } from '../services/googleAuth';
import { i18n, t } from '../i18n';
import { fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'Register'>;

const MIN_PASSWORD_LENGTH = 8;

/** What the error means for the owner, and which way out to offer. */
type Problem = { key: string; params?: Record<string, unknown>; action?: 'login' | 'google'; message?: string };

function registerProblem(error: unknown): Problem {
  const { status, code } = parseApiError(error);
  if (status === null) return { key: 'errors.network' };
  if (code === 'account_exists_password') return { action: 'login', key: 'errors.codes.account_exists_password' };
  if (code === 'account_exists_google') return { action: 'google', key: 'errors.codes.account_exists_google' };
  if (code === 'email_send_failed' || code === 'too_many_requests') return { key: `errors.codes.${code}` };
  if (status >= 500) return { key: 'errors.server' };
  return { key: 'signup.failed' };
}

export function RegisterScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { loginWithGoogle } = useAuth();
  const [shopName, setShopName] = useState('');
  const [email, setEmail] = useState(route.params?.gmail ?? '');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // A second tap before React re-renders must not send a second request.
  const inFlight = useRef(false);

  async function handleRegister() {
    if (inFlight.current) return;
    const gmail = email.trim().toLowerCase();
    const trimmedShopName = shopName.trim();

    if (!trimmedShopName || !gmail || !password) {
      setProblem({ key: 'signup.fillAll' });
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setProblem({ key: 'signup.shortPassword', params: { min: MIN_PASSWORD_LENGTH } });
      return;
    }

    inFlight.current = true;
    setProblem(null);
    setIsSubmitting(true);
    try {
      // The design asks only for a shop name; it is also used as the owner name.
      await register({
        fullName: trimmedShopName,
        gmail,
        language: i18n.language,
        password,
        shopName: trimmedShopName,
      });
      navigation.navigate('VerifyGmail', { gmail });
    } catch (error) {
      const { code, body } = parseApiError(error);
      const retryAfter = Number((body as { retryAfterSeconds?: unknown } | null)?.retryAfterSeconds);
      if (code === 'resend_cooldown') {
        // A code went out less than a minute ago (details were still updated): use that one.
        navigation.navigate('VerifyGmail', { gmail, resendInSeconds: retryAfter > 0 ? retryAfter : undefined });
      } else {
        setProblem(registerProblem(error));
      }
    } finally {
      inFlight.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleGoogle() {
    if (inFlight.current) return;
    inFlight.current = true;
    setIsSubmitting(true);
    try {
      const idToken = await signInWithGoogle();
      await loginWithGoogle(idToken);
    } catch (error) {
      // googleAuth throws translated messages (cancelled, no Play services); never show the server's English.
      setProblem(
        !axios.isAxiosError(error) && error instanceof Error && error.message
          ? { key: 'login.googleFailed', message: error.message }
          : { key: 'login.googleFailed' },
      );
    } finally {
      inFlight.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <FormScreen
      footer={
        // Design board .ft: Create account, then Continue with Google under it.
        <View style={styles.actions}>
          <PrimaryButton
            accessibilityLabel={t('signup.submit')}
            disabled={isSubmitting}
            label={isSubmitting ? t('signup.sending') : t('signup.submit')}
            onPress={handleRegister}
          />
          <View style={styles.dividerRow}>
            <View style={styles.divider} />
            <Text style={styles.dividerLabel}>{t('common.or')}</Text>
            <View style={styles.divider} />
          </View>
          <SecondaryButton
            disabled={isSubmitting}
            fontSize={16}
            icon={<GoogleLogo size={s(20)} />}
            label={t('signup.continueWithGoogle')}
            onPress={handleGoogle}
          />
          <View style={styles.footerLink}>
            <FooterLink
              action={t('signup.logIn')}
              onPress={() => navigation.navigate('Login')}
              prompt={t('signup.haveAccount')}
            />
          </View>
        </View>
      }
      onBack={navigation.canGoBack() ? navigation.goBack : undefined}
      subtitle={t('signup.subtitle')}
      title={t('signup.title')}
    >
      <View style={styles.form}>
        <FormInput
          autoCapitalize="words"
          label={t('signup.shopName')}
          onChangeText={setShopName}
          placeholder={t('signup.shopNamePlaceholder')}
          value={shopName}
        />
        <FormInput
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          label={t('signup.email')}
          onChangeText={setEmail}
          placeholder={t('signup.emailPlaceholder')}
          textContentType="emailAddress"
          value={email}
        />
        <FormInput
          autoCapitalize="none"
          autoComplete="new-password"
          label={t('signup.password')}
          onChangeText={setPassword}
          placeholder={t('signup.passwordPlaceholder')}
          secureTextEntry
          textContentType="newPassword"
          value={password}
        />
      </View>

      {problem ? <FormMessage message={problem.message ?? t(problem.key, problem.params)} style={styles.message} /> : null}
      {problem?.action === 'login' ? (
        <SecondaryButton
          accessibilityLabel={t('signup.logIn')}
          label={t('signup.logIn')}
          onPress={() => navigation.navigate('Login')}
          style={styles.action}
        />
      ) : null}
    </FormScreen>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    // Design board .f fields: 12 apart.
    form: {
      gap: s(12),
    },
    message: {
      marginTop: s(12),
    },
    action: {
      marginTop: s(12),
    },
    // Design board .ft: the actions pinned at the bottom, 10 apart.
    actions: {
      gap: s(10),
    },
    dividerRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
    },
    divider: {
      backgroundColor: palette.border,
      flex: 1,
      height: 1,
    },
    dividerLabel: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    footerLink: {
      marginTop: s(6),
    },
  });
}
