import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { changePassword } from '../api/account';
import { friendlyErrorMessage, parseApiError } from '../api/errors';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { FormScreen } from '../components/FormScreen';
import { PrimaryButton } from '../components/PrimaryButton';
import { useToast } from '../components/Toast';
import type { ProfileStackParamList } from '../navigation';
import { useShop } from '../shop/ShopProvider';
import { useScale, type Scale } from '../theme/useScale';
import { t } from '../i18n';

type Props = NativeStackScreenProps<ProfileStackParamList, 'ChangePassword'>;

// Same rules as Register (and the backend): 8 to 100 characters.
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 100;

type FieldErrors = { current?: string; next?: string; confirm?: string };

function validate(current: string, next: string, confirm: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!current) errors.current = t('changePassword.enterCurrent');
  if (next.length < MIN_PASSWORD) errors.next = t('changePassword.tooShort', { min: MIN_PASSWORD });
  else if (next.length > MAX_PASSWORD) errors.next = t('changePassword.tooLong', { max: MAX_PASSWORD });
  else if (current && next === current) errors.next = t('errors.codes.SAME_PASSWORD');
  if (!errors.next && confirm !== next) errors.confirm = t('reset.mismatch');
  return errors;
}

export function ChangePasswordScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { shop } = useShop();
  const { showToast } = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  if (shop && !shop.hasPassword) {
    return (
      <FormScreen onBack={navigation.goBack} title={t('profile.changePassword')}>
        <FormMessage message={t('errors.codes.NO_PASSWORD')} style={styles.message} tone="info" />
      </FormScreen>
    );
  }

  async function handleSave() {
    const fieldErrors = validate(current, next, confirm);
    setErrors(fieldErrors);
    setFormError('');
    if (Object.keys(fieldErrors).length > 0) return;

    setIsSaving(true);
    try {
      await changePassword(current, next);
      showToast(t('changePassword.done'));
      navigation.goBack();
    } catch (error) {
      const { code, status } = parseApiError(error);
      if (code === 'WRONG_PASSWORD') {
        setErrors({ current: t('errors.codes.WRONG_PASSWORD') });
      } else if (code === 'SAME_PASSWORD') {
        setErrors({ next: t('errors.codes.SAME_PASSWORD') });
      } else if (code === 'TOO_MANY_ATTEMPTS') {
        setFormError(t('errors.codes.TOO_MANY_ATTEMPTS'));
      } else if (code === 'NO_PASSWORD') {
        setFormError(t('errors.codes.NO_PASSWORD'));
      } else if (status === 400) {
        setFormError(t('changePassword.check'));
      } else {
        setFormError(friendlyErrorMessage(error, 'changePassword.failed'));
      }
    } finally {
      setIsSaving(false);
    }
  }

  function clearError(field: keyof FieldErrors) {
    if (errors[field]) setErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  return (
    <FormScreen
      footer={
        <PrimaryButton
          disabled={isSaving}
          label={isSaving ? t('changePassword.saving') : t('profile.changePassword')}
          onPress={handleSave}
        />
      }
      onBack={navigation.goBack}
      subtitle={t('changePassword.subtitle')}
      title={t('profile.changePassword')}
    >
      <View style={styles.form}>
        <FormInput
          autoCapitalize="none"
          autoComplete="current-password"
          error={errors.current}
          label={t('changePassword.current')}
          onChangeText={(text) => {
            setCurrent(text);
            clearError('current');
          }}
          secureToggle
          textContentType="password"
          value={current}
        />
        <FormInput
          autoCapitalize="none"
          autoComplete="new-password"
          error={errors.next}
          hint={t('changePassword.hint', { min: MIN_PASSWORD })}
          label={t('reset.newPassword')}
          onChangeText={(text) => {
            setNext(text);
            clearError('next');
          }}
          secureToggle
          textContentType="newPassword"
          value={next}
        />
        <FormInput
          autoCapitalize="none"
          autoComplete="new-password"
          error={errors.confirm}
          label={t('reset.confirmPassword')}
          onChangeText={(text) => {
            setConfirm(text);
            clearError('confirm');
          }}
          onSubmitEditing={handleSave}
          returnKeyType="done"
          secureToggle
          textContentType="newPassword"
          value={confirm}
        />
      </View>

      {formError ? <FormMessage message={formError} style={styles.message} /> : null}
    </FormScreen>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    form: {
      gap: s(18),
      marginTop: s(28),
    },
    message: {
      marginTop: s(20),
    },
  });
}
