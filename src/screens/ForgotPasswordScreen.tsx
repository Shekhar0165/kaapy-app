import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import axios from 'axios';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { forgotPassword } from '../api';
import { parseApiError } from '../api/errors';
import { customerForgotPassword } from '../customer/api';
import { FooterLink, FormScreen } from '../components/FormScreen';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { PrimaryButton } from '../components/PrimaryButton';
import type { RootStackParamList } from '../navigation';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'ForgotPassword'>;

/** Shop or customer (`account: 'customer'`): separate accounts, so separate passwords. */
export function ForgotPasswordScreen({ navigation, route }: Props) {
  const account = route.params?.account ?? 'shop';
  const isCustomer = account === 'customer';
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const [gmail, setGmail] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSendCode() {
    const normalizedGmail = gmail.trim().toLowerCase();

    if (!normalizedGmail) {
      setErrorMessage(t('forgot.fillEmail'));
      return;
    }

    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await (isCustomer ? customerForgotPassword : forgotPassword)(normalizedGmail);
      navigation.navigate('ResetPassword', { account, gmail: normalizedGmail });
    } catch (error) {
      if (parseApiError(error).code === 'resend_cooldown') {
        // A code went out moments ago and still works.
        navigation.navigate('ResetPassword', { account, gmail: normalizedGmail });
      } else if (axios.isAxiosError(error) && !error.response) {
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
        <View style={styles.actions}>
          <PrimaryButton
            disabled={isSubmitting}
            label={isSubmitting ? t('forgot.sending') : t('forgot.submit')}
            onPress={handleSendCode}
          />
          <View style={styles.footerLink}>
            <FooterLink
              action={t('forgot.logIn')}
              onPress={() => (isCustomer ? navigation.navigate('CustomerLogin') : navigation.navigate('Login'))}
              prompt={t('forgot.remembered')}
            />
          </View>
        </View>
      }
      onBack={navigation.goBack}
      subtitle={t('forgot.subtitle')}
      title={t('forgot.title')}
    >
      <FormInput
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        label={t('forgot.email')}
        onChangeText={setGmail}
        placeholder={isCustomer ? t('customerLogin.emailPlaceholder') : t('forgot.emailPlaceholder')}
        textContentType="emailAddress"
        value={gmail}
        />

      {errorMessage ? <FormMessage message={errorMessage} style={styles.message} /> : null}
    </FormScreen>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    message: {
      marginTop: s(12),
    },
    // Design board .ft: the action pinned at the bottom.
    actions: {
      gap: s(10),
    },
    footerLink: {
      marginTop: s(6),
    },
  });
}
