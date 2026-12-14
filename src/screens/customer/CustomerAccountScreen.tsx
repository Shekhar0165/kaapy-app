import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Avatar } from '../../components/Avatar';
import { FormInput } from '../../components/FormInput';
import { FormMessage } from '../../components/FormMessage';
import { BarChartIcon, ChevronRightIcon, GlobeIcon, WalletIcon } from '../../components/icons';
import { LanguageGrid } from '../../components/LanguageGrid';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SecondaryButton } from '../../components/SecondaryButton';
import { useToast } from '../../components/Toast';
import {
  fetchScore,
  getCustomerProfile,
  removeCustomerLocation,
  removeCustomerPhone,
  updateCustomerProfile,
  type CustomerProfile,
  type KaapyScore,
} from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import { applyLanguage, useLanguage } from '../../i18n/useLanguage';
import type { CustomerTabParamList, RootStackParamList } from '../../navigation';
import { fonts, palette } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { formatPhone } from '../../utils/format';
import { placeLabel } from './CustomerLocationScreen';

type Props = CompositeScreenProps<
  BottomTabScreenProps<CustomerTabParamList, 'Account'>,
  NativeStackScreenProps<RootStackParamList>
>;

/** The customer's email, mobile number and location (add / change / remove), name, app language, and log out. */
export function CustomerAccountScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { dataVersion, markDataChanged, signOut } = useCustomerSession();
  const { showToast } = useToast();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [score, setScore] = useState<KaapyScore | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    getCustomerProfile()
      .then((loaded) => {
        setProfile(loaded);
        setName(loaded.name ?? '');
      })
      .catch(() => setError(t('customerAccount.loadFailed')));
  }, [t, dataVersion]);

  useEffect(() => {
    fetchScore()
      .then(setScore)
      .catch(() => undefined);
  }, [dataVersion]);

  async function saveName() {
    setIsSaving(true);
    setError(null);
    try {
      const updated = await updateCustomerProfile({ name: name.trim() || null });
      setProfile(updated);
      setName(updated.name ?? '');
      showToast(t('customerAccount.saved'));
    } catch {
      setError(t('customerAccount.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  }

  function confirmRemovePhone() {
    Alert.alert(t('customerAccount.removePhoneTitle'), t('customerAccount.removePhoneBody'), [
      { style: 'cancel', text: t('common.cancel') },
      {
        onPress: async () => {
          try {
            setProfile(await removeCustomerPhone());
            markDataChanged();
            showToast(t('customerAccount.phoneRemoved'));
          } catch {
            showToast(t('customerAccount.saveFailed'));
          }
        },
        style: 'destructive',
        text: t('customerAccount.removePhone'),
      },
    ]);
  }

  function confirmRemoveLocation() {
    Alert.alert(t('customerAccount.removeLocationTitle'), t('customerAccount.removeLocationBody'), [
      { style: 'cancel', text: t('common.cancel') },
      {
        onPress: async () => {
          try {
            setProfile(await removeCustomerLocation());
            showToast(t('customerAccount.locationRemoved'));
          } catch {
            showToast(t('customerAccount.saveFailed'));
          }
        },
        style: 'destructive',
        text: t('customerAccount.removeLocation'),
      },
    ]);
  }

  function confirmLogout() {
    Alert.alert(t('profile.logoutTitle'), undefined, [
      { style: 'cancel', text: t('common.cancel') },
      { onPress: signOut, style: 'destructive', text: t('profile.logout') },
    ]);
  }

  const nameChanged = profile !== null && name.trim() !== (profile.name ?? '');

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title={t('customerAccount.title')} />

        <View style={styles.profile}>
          <Avatar fontSize={30} name={profile?.name || profile?.email || '…'} size={72} />
          {profile?.name ? <Text style={styles.profileName}>{profile.name}</Text> : null}
          <Text style={styles.label}>{t('customerAccount.email')}</Text>
          <Text numberOfLines={1} style={styles.email}>
            {profile ? profile.email : '…'}
          </Text>
        </View>

        <View style={styles.tg}>
          <View style={styles.tgRow}>
            <View style={styles.tgText}>
              <Text style={styles.tgLabel}>{t('customerAccount.phone')}</Text>
              <Text style={profile?.phone ? styles.value : styles.valueMissing}>
                {profile ? (profile.phone ? formatPhone(profile.phone) : t('customerAccount.phoneNotAdded')) : '…'}
              </Text>
            </View>
            {profile ? (
              <Text
                accessibilityRole="button"
                onPress={() => navigation.navigate('CustomerPhone', profile.phone ? { change: true } : undefined)}
                style={styles.action}
                suppressHighlighting
              >
                {profile.phone ? t('customerAccount.changePhone') : t('customerAccount.addPhone')}
              </Text>
            ) : null}
          </View>
          <Text style={styles.hint}>{t('customerAccount.phoneHint')}</Text>
          {profile?.phone ? (
            <Text accessibilityRole="button" onPress={confirmRemovePhone} style={styles.removeLink} suppressHighlighting>
              {t('customerAccount.removePhone')}
            </Text>
          ) : null}
        </View>

        <View style={styles.tg}>
          <View style={styles.tgRow}>
            <View style={styles.tgText}>
              <Text style={styles.tgLabel}>{t('customerAccount.location')}</Text>
              <Text style={profile?.location ? styles.value : styles.valueMissing}>
                {profile
                  ? profile.location
                    ? (placeLabel(profile.location) ?? t('customerLocation.savedNoArea'))
                    : t('customerAccount.locationNotShared')
                  : '…'}
              </Text>
            </View>
            {profile ? (
              <Text
                accessibilityRole="button"
                accessibilityLabel={
                  profile.location ? t('customerAccount.updateLocationA11y') : t('customerAccount.addLocationA11y')
                }
                onPress={() => navigation.navigate('CustomerLocation')}
                style={styles.action}
                suppressHighlighting
              >
                {profile.location ? t('customerAccount.changePhone') : t('customerAccount.addPhone')}
              </Text>
            ) : null}
          </View>
          <Text style={styles.hint}>{t('customerAccount.locationHint')}</Text>
          {profile?.location ? (
            <Text accessibilityRole="button" onPress={confirmRemoveLocation} style={styles.removeLink} suppressHighlighting>
              {t('customerAccount.removeLocation')}
            </Text>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('CustomerScore')}
          style={({ pressed }) => [styles.tg, styles.tgRow, pressed && styles.pressed]}
        >
          <BarChartIcon color={palette.accent} size={s(20)} />
          <Text style={[styles.tgLabel, styles.tgText]}>{t('score.title')}</Text>
          {score ? <Text style={styles.rowValue}>{t('score.accountValue', { max: score.max, score: score.score })}</Text> : null}
          <ChevronRightIcon color={palette.muted} size={s(18)} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('CustomerPayments')}
          style={({ pressed }) => [styles.tg, styles.tgRow, pressed && styles.pressed]}
        >
          <WalletIcon color={palette.accent} size={s(20)} />
          <Text style={[styles.tgLabel, styles.tgText]}>{t('customerAccount.payments')}</Text>
          <ChevronRightIcon color={palette.muted} size={s(18)} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('CustomerLanguage')}
          style={({ pressed }) => [styles.tg, styles.tgRow, pressed && styles.pressed]}
        >
          <GlobeIcon color={palette.accent} size={s(20)} />
          <Text style={[styles.tgLabel, styles.tgText]}>{t('customerAccount.language')}</Text>
          <Text style={styles.rowValue}>{language.nativeName}</Text>
          <ChevronRightIcon color={palette.muted} size={s(18)} />
        </Pressable>

        <View style={styles.section}>
          <FormInput
            autoCapitalize="words"
            label={t('customerAccount.name')}
            maxLength={60}
            onChangeText={setName}
            placeholder={t('customerAccount.namePlaceholder')}
            value={name}
          />
          {error ? <FormMessage message={error} /> : null}
          {nameChanged ? (
            <PrimaryButton
              disabled={isSaving}
              label={isSaving ? t('common.saving') : t('common.save')}
              onPress={saveName}
            />
          ) : null}
        </View>

        <View style={styles.spacer} />
        <SecondaryButton label={t('profile.logout')} onPress={confirmLogout} />
      </ScrollView>
    </SafeAreaView>
  );
}

/** Language for the app and for the customer's notifications (saved on the server too). */
export function CustomerLanguageScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'CustomerLanguage'>) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { code } = useLanguage();
  const { showToast } = useToast();

  async function choose(next: string) {
    await applyLanguage(next, { chosen: true });
    try {
      await updateCustomerProfile({ language: next });
    } catch {
      // The app language changed anyway; notifications follow next time it saves.
      showToast(t('language.serverFailed'));
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader onBack={navigation.goBack} title={t('language.title')} />
        <LanguageGrid onSelect={choose} selected={code} />
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    content: {
      flexGrow: 1,
      paddingBottom: s(26),
      paddingHorizontal: s(20),
    },
    profile: {
      alignItems: 'center',
      gap: s(2),
      marginBottom: s(12),
    },
    profileName: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(17),
      marginTop: s(6),
    },
    label: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
      marginTop: s(6),
    },
    email: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
    },
    // The board's list rows: 14 above and below, a line under each.
    tg: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      gap: s(4),
      paddingVertical: s(14),
    },
    tgRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
    },
    tgText: {
      flex: 1,
      gap: s(2),
    },
    tgLabel: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
    },
    value: {
      color: palette.text,
      ...fonts.regular,
      fontSize: s.font(14),
    },
    valueMissing: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
    },
    action: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(14),
      paddingHorizontal: s(4),
      paddingVertical: s(8),
    },
    removeLink: {
      alignSelf: 'flex-start',
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(13),
      paddingTop: s(4),
    },
    hint: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
      lineHeight: s.line(17),
    },
    section: {
      gap: s(12),
      marginTop: s(20),
    },
    pressed: {
      opacity: 0.7,
    },
    rowValue: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
    },
    spacer: {
      flex: 1,
      minHeight: s(24),
    },
  });
}
