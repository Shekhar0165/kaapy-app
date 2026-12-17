import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import axios from 'axios';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { resendVerification } from '../api';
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
import { fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { login, loginWithGoogle } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleLogin() {
    if (!email.trim() || !password) {
      setErrorMessage(t('login.fillAll'));
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await login(email.trim(), password);
    } catch (error) {
      if (parseApiError(error).code === 'email_not_verified') {
        // Right password, email never confirmed: send a fresh code and go confirm it.
        await openVerification(email.trim().toLowerCase());
      } else if (axios.isAxiosError(error) && !error.response) {
        setErrorMessage(t('errors.network'));
      } else if (axios.isAxiosError(error) && error.response?.status === 401) {
        setErrorMessage(t('login.invalid'));
      } else {
        setErrorMessage(t('login.failed'));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function openVerification(gmail: string) {
    let resendInSeconds: number | undefined;
    try {
      await resendVerification(gmail);
    } catch (error) {
      const { code, body } = parseApiError(error);
      const retryAfter = Number((body as { retryAfterSeconds?: unknown } | null)?.retryAfterSeconds);
      // A code sent moments ago still works; otherwise the code screen offers Resend.
      resendInSeconds = code === 'resend_cooldown' && retryAfter > 0 ? retryAfter : 0;
    }
    navigation.navigate('VerifyGmail', { fromLogin: true, gmail, resendInSeconds });
  }

  async function handleGoogleLogin() {
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      const idToken = await signInWithGoogle();
      await loginWithGoogle(idToken);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        // Never the server's English text.
        setErrorMessage(t('login.googleFailed'));
        return;
      }
      setErrorMessage(error instanceof Error && error.message ? error.message : t('login.googleFailed'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <FormScreen
      footer={
        // Design board .ft: Log in, then Continue with Google under it.
        <View style={styles.actions}>
          <PrimaryButton
            disabled={isSubmitting}
            label={isSubmitting ? t('login.submitting') : t('login.submit')}
            onPress={handleLogin}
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
            label={t('login.google')}
            onPress={handleGoogleLogin}
          />
          <View style={styles.footerLink}>
            <FooterLink
              action={t('login.createAccount')}
              onPress={() => navigation.navigate('Register')}
              prompt={t('login.newHere')}
            />
          </View>
        </View>
      }
      onBack={navigation.canGoBack() ? navigation.goBack : undefined}
      subtitle={t('login.subtitle')}
      title={t('login.title')}
    >
      <View style={styles.form}>
        <FormInput
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          label={t('login.email')}
          onChangeText={setEmail}
          placeholder={t('login.emailPlaceholder')}
          textContentType="emailAddress"
          value={email}
        />
        <FormInput
          autoCapitalize="none"
          autoComplete="password"
          label={t('login.password')}
          onChangeText={setPassword}
          placeholder={t('login.passwordPlaceholder')}
          secureTextEntry
          textContentType="password"
          value={password}
        />
        <View style={styles.forgotRow}>
          <Text
            accessibilityRole="link"
            onPress={() => navigation.navigate('ForgotPassword')}
            style={styles.forgotLink}
            suppressHighlighting
          >
            {t('login.forgot')}
          </Text>
        </View>
      </View>

      {errorMessage ? <FormMessage message={errorMessage} style={styles.message} /> : null}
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
      fontSize: s.font(13),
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
      fontSize: s.font(13),
    },
    footerLink: {
      marginTop: s(6),
    },
  });
}
