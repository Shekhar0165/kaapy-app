import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage, parseApiError } from '../../api/errors';
import { FooterLink, FormScreen } from '../../components/FormScreen';
import { FormInput } from '../../components/FormInput';
import { FormMessage } from '../../components/FormMessage';
import { GoogleLogo } from '../../components/icons';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SecondaryButton } from '../../components/SecondaryButton';
import { useCustomerSession } from '../../customer/CustomerSession';
import type { RootStackParamList } from '../../navigation';
import { signInWithGoogle } from '../../services/googleAuth';
import { fonts, palette } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { googleErrorMessage } from './customerAuthErrors';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerLogin'>;

/**
 * Customer log-in: Continue with Google, or email and password. The mobile
 * number (which finds their khatas) is added after, from the dashboard.
 */
export function CustomerLoginScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { logInWithPassword, signInWithGoogle: startGoogleSession } = useCustomerSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  // A second tap before React re-renders must not send a second request.
  const inFlight = useRef(false);

  async function run(task: () => Promise<void>, onError: (failure: unknown) => string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    setIsBusy(true);
    try {
      await task();
      // Signed in: the navigator switches to the customer's dashboard.
    } catch (failure) {
      setError(onError(failure));
      setIsBusy(false);
    } finally {
      inFlight.current = false;
    }
  }

  function handleLogin() {
    const address = email.trim().toLowerCase();
    if (!address || !password) {
      setError(t('customerSignup.fillLogin'));
      return;
    }
    run(
      () => logInWithPassword(address, password),
      (failure) => (parseApiError(failure).status === 401 ? t('login.invalid') : friendlyErrorMessage(failure, 'login.failed')),
    );
  }

  function handleGoogle() {
    run(async () => startGoogleSession(await signInWithGoogle()), googleErrorMessage);
  }

  return (
    <FormScreen
      footer={
        // Design board .ft: Log in, then Continue with Google under it.
        <View style={styles.actions}>
          <PrimaryButton
            disabled={isBusy}
            label={isBusy ? t('login.submitting') : t('login.submit')}
            onPress={handleLogin}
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
            label={t('login.google')}
            onPress={handleGoogle}
          />
          <View style={styles.footerLink}>
            <FooterLink
              action={t('login.createAccount')}
              onPress={() => navigation.navigate('CustomerRegister')}
              prompt={t('login.newHere')}
            />
          </View>
        </View>
      }
      onBack={navigation.canGoBack() ? navigation.goBack : undefined}
      subtitle={t('customerLogin.subtitle')}
      title={t('customerLogin.title')}
    >
      <View style={styles.form}>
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
          autoComplete="password"
          label={t('login.password')}
          onChangeText={setPassword}
          onSubmitEditing={handleLogin}
          placeholder={t('login.passwordPlaceholder')}
          secureTextEntry
          textContentType="password"
          value={password}
        />
        <View style={styles.forgotRow}>
          <Text
            accessibilityRole="link"
            onPress={() => navigation.navigate('ForgotPassword', { account: 'customer' })}
            style={styles.forgotLink}
            suppressHighlighting
          >
            {t('login.forgot')}
          </Text>
        </View>
      </View>

      {error ? <FormMessage message={error} style={styles.message} /> : null}
    </FormScreen>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    // Design board .f fields: 12 apart.
    form: {
      gap: s(12),
    },
    // Design board: a 12px bold green link, right-aligned under the fields.
    forgotRow: {
      alignItems: 'flex-end',
      marginTop: s(-4),
    },
    forgotLink: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(12),
      paddingVertical: s(6),
    },
    message: {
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
      fontSize: s.font(12),
    },
    footerLink: {
      marginTop: s(6),
    },
  });
}
