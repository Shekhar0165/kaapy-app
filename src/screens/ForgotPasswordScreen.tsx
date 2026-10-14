import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import axios from 'axios';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { forgotPassword } from '../api';
import { FooterLink, FormScreen } from '../components/FormScreen';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { PrimaryButton } from '../components/PrimaryButton';
import type { RootStackParamList } from '../navigation';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'ForgotPassword'>;

export function ForgotPasswordScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const [gmail, setGmail] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSendCode() {
    const normalizedGmail = gmail.trim();

    if (!normalizedGmail) {
      setErrorMessage(t('forgot.fillEmail'));
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await forgotPassword(normalizedGmail);
      navigation.navigate('ResetPassword', { gmail: normalizedGmail });
    } catch (error) {
      if (axios.isAxiosError(error) && !error.response) {
        setErrorMessage(t('errors.network'));
      } else {
        setErrorMessage(t('forgot.failed'));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <FormScreen
      footer={
        <FooterLink
          action={t('forgot.logIn')}
          onPress={() => navigation.navigate('Login')}
          prompt={t('forgot.remembered')}
        />
      }
      onBack={navigation.goBack}
      subtitle={t('forgot.subtitle')}
      title={t('forgot.title')}
    >
      <View style={styles.form}>
        <FormInput
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          label={t('forgot.email')}
          onChangeText={setGmail}
          placeholder={t('forgot.emailPlaceholder')}
          textContentType="emailAddress"
          value={gmail}
        />
      </View>

      {errorMessage ? <FormMessage message={errorMessage} style={styles.message} /> : null}

      <PrimaryButton
        disabled={isSubmitting}
        label={isSubmitting ? t('forgot.sending') : t('forgot.submit')}
        onPress={handleSendCode}
        style={styles.submitButton}
      />
    </FormScreen>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    form: {
      marginTop: s(32),
    },
    message: {
      marginTop: s(20),
    },
    submitButton: {
      marginTop: s(28),
    },
  });
}
