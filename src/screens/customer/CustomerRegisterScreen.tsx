import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { parseApiError } from '../../api/errors';
import { FooterLink, FormScreen } from '../../components/FormScreen';
import { FormInput } from '../../components/FormInput';
import { FormMessage } from '../../components/FormMessage';
import { GoogleLogo } from '../../components/icons';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SecondaryButton } from '../../components/SecondaryButton';
import { registerCustomer } from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import { i18n } from '../../i18n';
import type { RootStackParamList } from '../../navigation';
import { signInWithGoogle } from '../../services/googleAuth';
import { fonts, palette } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { cooldownSeconds, EMAIL_PATTERN, googleErrorMessage, MIN_PASSWORD_LENGTH } from './customerAuthErrors';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerRegister'>;

/** What went wrong, and which way out to offer. */
type Problem = { message: string; action?: 'login' | 'google' };

/**
 * Customer sign-up: Continue with Google, or name, email and password (the
 * email is confirmed with a 6-digit code before the account exists). Separate
 * from shop accounts: the same email may have one of each.
 */
export function CustomerRegisterScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { signInWithGoogle: startGoogleSession } = useCustomerSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState(route.params?.email ?? '');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const inFlight = useRef(false);

  function registerProblem(error: unknown): Problem {
    const { status, code } = parseApiError(error);
    if (status === null) return { message: t('errors.network') };
    if (code === 'account_exists_password') return { action: 'login', message: t('errors.codes.account_exists_password') };
    if (code === 'account_exists_google') return { action: 'google', message: t('errors.codes.account_exists_google') };
    if (code === 'email_send_failed' || code === 'too_many_requests') return { message: t(`errors.codes.${code}`) };
    if (status >= 500) return { message: t('errors.server') };
    return { message: t('signup.failed') };
  }

  async function handleRegister() {
    if (inFlight.current) return;
    const address = email.trim().toLowerCase();
    if (!address || !password) {
      setProblem({ message: t('customerSignup.fillAll') });
      return;
    }
    if (!EMAIL_PATTERN.test(address)) {
      setProblem({ message: t('customerLogin.emailInvalid') });
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setProblem({ message: t('signup.shortPassword', { min: MIN_PASSWORD_LENGTH }) });
      return;
    }
    inFlight.current = true;
    setProblem(null);
    setIsBusy(true);
    try {
      await registerCustomer({ email: address, language: i18n.language, name: name.trim() || undefined, password });
      navigation.navigate('VerifyGmail', { account: 'customer', gmail: address });
    } catch (error) {
      const wait = cooldownSeconds(error);
      // A code went out moments ago and still works: go and enter it.
      if (wait !== null) navigation.navigate('VerifyGmail', { account: 'customer', gmail: address, resendInSeconds: wait });
      else setProblem(registerProblem(error));
    } finally {
      inFlight.current = false;
      setIsBusy(false);
    }
  }

  async function handleGoogle() {
    if (inFlight.current) return;
    inFlight.current = true;
    setProblem(null);
    setIsBusy(true);
    try {
      await startGoogleSession(await signInWithGoogle());
      // Signed in: the navigator switches to the customer's dashboard.
    } catch (error) {
      setProblem({ message: googleErrorMessage(error) });
      setIsBusy(false);
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <FormScreen
      footer={
        // Design board .ft: Create account, then Continue with Google under it.
        <View style={styles.actions}>
          <PrimaryButton
            disabled={isBusy}
            label={isBusy ? t('signup.sending') : t('signup.submit')}
            onPress={handleRegister}
          />
          <View style={styles.dividerRow}>
            <View style={styles.divider} />
            <Text style={styles.dividerLabel}>{t('common.or')}</Text>
            <View style={styles.divider} />
          </View>
          <SecondaryButton
            disabled={isBusy}
            fontSize={16}
            icon={<GoogleLogo size={s(20)} />}
            label={t('signup.continueWithGoogle')}
            onPress={handleGoogle}
          />
          <View style={styles.footerLink}>
            <FooterLink
              action={t('signup.logIn')}
              onPress={() => navigation.navigate('CustomerLogin')}
              prompt={t('signup.haveAccount')}
            />
          </View>
        </View>
      }
      onBack={navigation.canGoBack() ? navigation.goBack : undefined}
      subtitle={t('customerSignup.subtitle')}
      title={t('customerSignup.title')}
    >
      <View style={styles.form}>
        <FormInput
          autoCapitalize="words"
          autoComplete="name"
          label={t('customerSignup.name')}
          maxLength={60}
          onChangeText={setName}
          placeholder={t('customerSignup.namePlaceholder')}
          textContentType="name"
          value={name}
        />
        <FormInput
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          label={t('customerLogin.emailLabel')}
          maxLength={254}
          onChangeText={setEmail}
          placeholder={t('customerLogin.emailPlaceholder')}
          textContentType="emailAddress"
          value={email}
        />
        <FormInput
          autoCapitalize="none"
          autoComplete="new-password"
          label={t('signup.password')}
          onChangeText={setPassword}
          onSubmitEditing={handleRegister}
          placeholder={t('signup.passwordPlaceholder')}
          secureTextEntry
          textContentType="newPassword"
          value={password}
        />
      </View>

      {problem ? <FormMessage message={problem.message} style={styles.message} /> : null}
      {problem?.action === 'login' ? (
        <SecondaryButton
          label={t('signup.logIn')}
          onPress={() => navigation.navigate('CustomerLogin')}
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
