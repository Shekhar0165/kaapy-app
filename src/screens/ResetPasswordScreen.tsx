import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import axios from 'axios';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Trans, useTranslation } from 'react-i18next';

import { resetPassword } from '../api';
import { FormScreen } from '../components/FormScreen';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { OtpInput } from '../components/OtpInput';
import { PrimaryButton } from '../components/PrimaryButton';
import type { RootStackParamList } from '../navigation';
import { fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'ResetPassword'>;

const MIN_PASSWORD_LENGTH = 8;

export function ResetPasswordScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleResetPassword() {
    if (!code.trim() || !password || !confirmPassword) {
      setErrorMessage(t('reset.fillAll'));
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setErrorMessage(t('reset.shortPassword', { min: MIN_PASSWORD_LENGTH }));
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage(t('reset.mismatch'));
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await resetPassword(route.params.gmail, code.trim(), password);
      navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        setErrorMessage(t('reset.invalidCode'));
      } else if (axios.isAxiosError(error) && !error.response) {
        setErrorMessage(t('errors.network'));
      } else {
        setErrorMessage(t('reset.failed'));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <FormScreen
      onBack={navigation.goBack}
      relaxedSubtitle
      subtitle={
        <Trans
          components={{ bold: <Text style={styles.email} /> }}
          i18nKey="reset.subtitle"
          values={{ email: route.params.gmail }}
        />
      }
      title={t('reset.title')}
    >
      <View style={styles.form}>
        <View style={styles.codeField}>
          <Text style={styles.label}>{t('reset.codeLabel')}</Text>
          <OtpInput
            accessibilityLabel={t('reset.codeA11y')}
            autoFocus
            length={6}
            onChangeText={setCode}
            value={code}
          />
        </View>
        <FormInput
          autoCapitalize="none"
          autoComplete="new-password"
          label={t('reset.newPassword')}
          onChangeText={setPassword}
          placeholder={t('reset.newPasswordPlaceholder')}
          secureTextEntry
          textContentType="newPassword"
          value={password}
        />
        <FormInput
          autoCapitalize="none"
          autoComplete="new-password"
          label={t('reset.confirmPassword')}
          onChangeText={setConfirmPassword}
          placeholder={t('reset.confirmPlaceholder')}
          secureTextEntry
          textContentType="newPassword"
          value={confirmPassword}
        />
      </View>

      {errorMessage ? <FormMessage message={errorMessage} style={styles.message} /> : null}

      <PrimaryButton
        disabled={isSubmitting}
        label={isSubmitting ? t('reset.submitting') : t('reset.submit')}
        onPress={handleResetPassword}
        style={styles.submitButton}
      />
    </FormScreen>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    email: {
      color: palette.text,
      ...fonts.bold,
    },
    form: {
      gap: s(18),
      marginTop: s(28),
    },
    codeField: {
      gap: s(8),
    },
    label: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(14),
    },
    message: {
      marginTop: s(20),
    },
    submitButton: {
      marginTop: s(28),
    },
  });
}
