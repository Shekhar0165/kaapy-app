import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { usePopup } from '../../components/Popup';
import { Avatar } from '../../components/Avatar';
import { FormInput } from '../../components/FormInput';
import { FormMessage } from '../../components/FormMessage';
import { BarChartIcon, ChevronRightIcon, GlobeIcon, MessageIcon, UserIcon, WalletIcon } from '../../components/icons';
import { useKycStatus } from '../../components/KycBanner';
import { LanguageGrid } from '../../components/LanguageGrid';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SecondaryButton } from '../../components/SecondaryButton';
import { useToast } from '../../components/Toast';
import {
  fetchCustomerKyc,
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
  const kyc = useKycStatus(fetchCustomerKyc, navigation);
  const { language } = useLanguage();
  const { dataVersion, markDataChanged, signOut } = useCustomerSession();
  const { showToast } = useToast();
  const { showPopup } = usePopup();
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

  async function removePhone() {
    try {
      setProfile(await removeCustomerPhone());
      markDataChanged();
      showToast(t('customerAccount.phoneRemoved'));
    } catch {
      showToast(t('customerAccount.saveFailed'));
    }
  }

  async function removeLocation() {
    try {
      setProfile(await removeCustomerLocation());
      showToast(t('customerAccount.locationRemoved'));
    } catch {
      showToast(t('customerAccount.saveFailed'));
    }
  }

  function confirmRemovePhone() {
    showPopup({
      icon: 'phone',
      message: t('customerAccount.removePhoneBody'),
      primary: { label: t('customerAccount.removePhone'), onPress: removePhone },
      secondary: { label: t('common.cancel') },
      title: t('customerAccount.removePhoneTitle'),
      tone: 'danger',
    });
  }

  function confirmRemoveLocation() {
    showPopup({
      icon: 'location',
      message: t('customerAccount.removeLocationBody'),
      primary: { label: t('customerAccount.removeLocation'), onPress: removeLocation },
      secondary: { label: t('common.cancel') },
      title: t('customerAccount.removeLocationTitle'),
      tone: 'danger',
    });
  }

  function confirmLogout() {
    showPopup({
      icon: 'logout',
      primary: { label: t('profile.logout'), onPress: signOut },
      secondary: { label: t('common.cancel') },
      title: t('profile.logoutTitle'),
      tone: 'danger',
    });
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
              <Pressable
                accessibilityRole="button"
                hitSlop={4}
                onPress={() => navigation.navigate('CustomerPhone', profile.phone ? { change: true } : undefined)}
                style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
              >
                <Text style={styles.action}>
                  {profile.phone ? t('customerAccount.changePhone') : t('customerAccount.addPhone')}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.hint}>{t('customerAccount.phoneHint')}</Text>
          {profile?.phone ? (
            <Pressable
              accessibilityRole="button"
              onPress={confirmRemovePhone}
              style={({ pressed }) => [styles.removeButton, pressed && styles.pressed]}
            >
              <Text style={styles.removeLink}>{t('customerAccount.removePhone')}</Text>
            </Pressable>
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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  profile.location ? t('customerAccount.updateLocationA11y') : t('customerAccount.addLocationA11y')
                }
                hitSlop={4}
                onPress={() => navigation.navigate('CustomerLocation')}
                style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
              >
                <Text style={styles.action}>
                  {profile.location ? t('customerAccount.changeLocation') : t('customerAccount.addLocation')}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.hint}>{t('customerAccount.locationHint')}</Text>
          {profile?.location ? (
            <Pressable
              accessibilityRole="button"
              onPress={confirmRemoveLocation}
              style={({ pressed }) => [styles.removeButton, pressed && styles.pressed]}
            >
              <Text style={styles.removeLink}>{t('customerAccount.removeLocation')}</Text>
            </Pressable>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('CustomerKyc')}
          style={({ pressed }) => [styles.tg, styles.tgRow, pressed && styles.pressed]}
        >
          <UserIcon color={palette.accent} size={s(20)} />
          <Text style={[styles.tgLabel, styles.tgText]}>{t('kyc.title')}</Text>
          {kyc ? <Text style={styles.rowValue}>{t(`kyc.status.${kyc.status}`)}</Text> : null}
          <ChevronRightIcon color={palette.muted} size={s(18)} />
        </Pressable>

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
          onPress={() => navigation.navigate('CustomerComplaints')}
          style={({ pressed }) => [styles.tg, styles.tgRow, pressed && styles.pressed]}
        >
          <MessageIcon color={palette.accent} size={s(20)} />
          <Text style={[styles.tgLabel, styles.tgText]}>{t('complaint.myComplaints')}</Text>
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
      fontSize: s.font(13),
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
    // Text actions, each at least 44 tall to tap.
    actionButton: {
      flexShrink: 1,
      justifyContent: 'center',
      maxWidth: '45%',
      minHeight: s(44),
      paddingHorizontal: s(4),
    },
    action: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(14),
      lineHeight: s.line(20),
      textAlign: 'right',
    },
    removeButton: {
      alignSelf: 'flex-start',
      justifyContent: 'center',
      minHeight: s(44),
    },
    removeLink: {
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      lineHeight: s.line(20),
    },
    hint: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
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
