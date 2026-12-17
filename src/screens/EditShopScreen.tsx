import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { friendlyErrorMessage, parseApiError } from '../api/errors';
import { updateShopName, type Shop } from '../api/shop';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { FormScreen } from '../components/FormScreen';
import { ChevronRightIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { Bone, Skeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import type { ProfileStackParamList } from '../navigation';
import { useShop } from '../shop/ShopProvider';
import { fonts, palette, radius, sizes } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { containsHtml, shopAddressSummary } from '../utils/address';
import { t } from '../i18n';

type Props = NativeStackScreenProps<ProfileStackParamList, 'EditShop'>;

const MIN_NAME = 2;
const MAX_NAME = 60;

function validateShopName(name: string): string | undefined {
  if (name.length < MIN_NAME) return t('editShop.nameShort', { min: MIN_NAME });
  if (name.length > MAX_NAME) return t('editShop.nameLong', { max: MAX_NAME });
  if (containsHtml(name)) return t('editShop.nameHtml');
  return undefined;
}

export function EditShopScreen({ navigation, route }: Props) {
  const { shop } = useShop();
  const { s } = useScale();
  const styles = createStyles(s);

  if (!shop) {
    // The three boxes of the form: shop name, email (with its hint) and address.
    return (
      <FormScreen onBack={navigation.goBack} subtitle={t('editShop.subtitle')} title={t('profile.editShop')}>
        <Skeleton label={t('profile.loading')} style={styles.form}>
          <Bone height={sizes.inputHeight} round={radius.input} />
          <View style={styles.fieldSkeleton}>
            <Bone height={sizes.inputHeight} round={radius.input} />
            <Bone width="65%" />
          </View>
          <Bone height={sizes.inputHeight} round={radius.input} />
        </Skeleton>
      </FormScreen>
    );
  }

  // Mount the form only once the shop is loaded, so its fields start from real data.
  return <EditShopForm navigation={navigation} route={route} shop={shop} />;
}

function EditShopForm({ navigation, shop }: Props & { shop: Shop }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { setShop } = useShop();
  const { showToast } = useToast();
  const originalName = shop.shopName;
  const [shopName, setShopName] = useState(originalName);
  const [nameError, setNameError] = useState<string>();
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const trimmedName = shopName.trim();
  const hasChanges = trimmedName !== originalName;
  const address = shopAddressSummary(shop);

  async function handleSave() {
    if (!hasChanges || isSaving) return;
    const error = validateShopName(trimmedName);
    setNameError(error);
    setFormError('');
    if (error) return;

    setIsSaving(true);
    try {
      setShop(await updateShopName(trimmedName));
      showToast(t('editShop.saved'));
      navigation.goBack();
    } catch (saveError) {
      const { status, messages } = parseApiError(saveError);
      if (status === 400 && messages.length > 0) {
        // The server's English text is never shown; only that the name was rejected.
        setNameError(t('editShop.nameServer'));
      } else {
        setFormError(friendlyErrorMessage(saveError, 'editShop.saveFailed'));
      }
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <FormScreen
      footer={
        <PrimaryButton
          disabled={!hasChanges || isSaving}
          label={isSaving ? t('common.saving') : t('editShop.save')}
          onPress={handleSave}
        />
      }
      onBack={navigation.goBack}
      subtitle={t('editShop.subtitle')}
      title={t('profile.editShop')}
    >
      <View style={styles.form}>
        <FormInput
          autoCapitalize="words"
          error={nameError}
          label={t('signup.shopName')}
          maxLength={MAX_NAME + 10}
          onChangeText={(text) => {
            setShopName(text);
            if (nameError) setNameError(undefined);
          }}
          placeholder={t('signup.shopNamePlaceholder')}
          returnKeyType="done"
          value={shopName}
        />

        <FormInput
          editable={false}
          hint={
            shop.isGmailVerify
              ? t('editShop.emailVerifiedHint')
              : t('editShop.emailHint')
          }
          label={t('signup.email')}
          value={shop.gmail}
        />

        {/* Same white box as the fields above: small label inside, value below. */}
        <Pressable
          accessibilityHint={t('profile.addressHint')}
          accessibilityLabel={`Address: ${address ?? 'not added'}`}
          accessibilityRole="button"
          onPress={() => navigation.navigate('ShopAddress')}
          style={({ pressed }) => [styles.addressBox, pressed && styles.pressed]}
        >
          <View style={styles.addressCopy}>
            <Text style={styles.label}>{t('editShop.address')}</Text>
            <Text style={[styles.addressText, !address && styles.addressPlaceholder]}>
              {address ?? t('profile.addAddress')}
            </Text>
          </View>
          <ChevronRightIcon color={palette.muted} size={s(20)} />
        </Pressable>
      </View>

      {formError ? <FormMessage message={formError} style={styles.message} /> : null}
    </FormScreen>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    form: {
      gap: s(12),
    },
    fieldSkeleton: {
      gap: s(6),
    },
    addressBox: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      minHeight: s.line(sizes.inputHeight),
      paddingLeft: s(14),
      paddingRight: s(12),
      paddingVertical: s(9),
    },
    pressed: {
      opacity: 0.7,
    },
    addressCopy: {
      flex: 1,
      gap: s(2),
    },
    label: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(13),
    },
    addressText: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(16),
      lineHeight: s.line(22),
    },
    addressPlaceholder: {
      color: palette.placeholder,
    },
    message: {
      marginTop: s(12),
    },
  });
}
