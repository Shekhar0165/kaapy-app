import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../auth';
import { FormMessage } from '../components/FormMessage';
import { CheckIcon, ChevronRightIcon, GearIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import type { ProfileStackParamList } from '../navigation';
import { useShop } from '../shop/ShopProvider';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { shopAddressSummary } from '../utils/address';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { initialOf } from '../utils/grapheme';

type Props = NativeStackScreenProps<ProfileStackParamList, 'ProfileHome'>;

export function ProfileScreen({ navigation }: Props) {
  const { logout } = useAuth();
  const { shop, status, error, isRefreshing, refresh } = useShop();
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();

  function confirmLogout() {
    Alert.alert(t('profile.logoutTitle'), undefined, [
      { style: 'cancel', text: t('common.cancel') },
      { onPress: logout, style: 'destructive', text: t('profile.logout') },
    ]);
  }

  const address = shop ? shopAddressSummary(shop) : null;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            colors={[palette.accent]}
            onRefresh={refresh}
            refreshing={isRefreshing}
            tintColor={palette.accent}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('profile.title')}
          </Text>
        </View>

        {shop ? (
          <View style={styles.identity}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initialOf(shop.shopName)}</Text>
            </View>
            <Text numberOfLines={2} style={styles.shopName}>
              {shop.shopName}
            </Text>
            <View style={styles.emailRow}>
              <Text numberOfLines={1} style={styles.email}>
                {shop.gmail}
              </Text>
              {shop.isGmailVerify ? (
                <View style={styles.badge}>
                  <CheckIcon color={palette.tealDark} size={s(12)} strokeWidth={3} />
                  <Text style={styles.badgeText}>{t('profile.verified')}</Text>
                </View>
              ) : null}
            </View>
          </View>
        ) : status === 'loading' ? (
          <View style={styles.stateBox}>
            <ActivityIndicator accessibilityLabel={t('profile.loading')} color={palette.accent} />
          </View>
        ) : (
          <View style={styles.stateBox}>
            <Text style={styles.stateText}>{error ?? t('profile.loadFailed')}</Text>
            <PrimaryButton
              disabled={isRefreshing}
              label={isRefreshing ? t('profile.tryingAgain') : t('common.tryAgain')}
              onPress={refresh}
              style={styles.retryButton}
            />
          </View>
        )}

        {/* A refresh failed but we still have the last loaded details */}
        {shop && error ? <FormMessage message={error} style={styles.staleMessage} /> : null}

        {shop ? (
          <View style={[styles.card, styles.detailsCard]}>
            <ProfileRow
              accessibilityHint={t('profile.addressHint')}
              label={t('profile.address')}
              onPress={() => navigation.navigate('ShopAddress')}
              s={s}
              value={address ?? t('profile.addAddress')}
            />
          </View>
        ) : null}

        <View style={[styles.card, styles.actionsCard]}>
          {shop ? (
            <>
              <ProfileRow
                divider
                label={t('profile.editShop')}
                onPress={() => navigation.navigate('EditShop')}
                s={s}
              />
              <ProfileRow
                divider
                label={t('profile.changePassword')}
                onPress={() => navigation.navigate('ChangePassword')}
                s={s}
              />
            </>
          ) : null}
          <ProfileRow
            divider
            icon={<GearIcon color={palette.text} size={s(20)} />}
            label={t('profile.settings')}
            onPress={() => navigation.navigate('Settings')}
            s={s}
          />
          <ProfileRow danger label={t('profile.logout')} onPress={confirmLogout} s={s} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function ProfileRow({
  label,
  value,
  onPress,
  divider,
  danger,
  accessibilityHint,
  icon,
  s,
}: {
  label: string;
  icon?: ReactNode;
  value?: string;
  onPress: () => void;
  divider?: boolean;
  danger?: boolean;
  accessibilityHint?: string;
  s: Scale;
}) {
  const styles = rowStyles(s);

  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={value ? `${label}: ${value}` : label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        value ? styles.rowWithValue : null,
        divider && styles.divider,
        pressed && styles.pressed,
      ]}
    >
      {icon}
      <View style={styles.copy}>
        <Text style={value ? styles.labelSmall : danger ? styles.labelDanger : styles.label}>
          {label}
        </Text>
        {value ? <Text style={styles.value}>{value}</Text> : null}
      </View>
      {danger ? null : <ChevronRightIcon color={palette.muted} size={s(20)} />}
    </Pressable>
  );
}

function rowStyles(s: Scale) {
  return StyleSheet.create({
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
      minHeight: s(56),
    },
    rowWithValue: {
      minHeight: s(64),
      paddingVertical: s(10),
    },
    divider: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
    },
    pressed: {
      opacity: 0.6,
    },
    copy: {
      flex: 1,
      gap: s(2),
    },
    label: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(16),
    },
    labelDanger: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(16),
    },
    labelSmall: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    value: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(16),
      lineHeight: s.line(22),
    },
  });
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    content: {
      paddingBottom: s(24),
      paddingHorizontal: s(20),
      paddingTop: s(24),
    },
    titleRow: {
      minHeight: s(48),
      justifyContent: 'center',
    },
    title: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(28),
      letterSpacing: -0.5,
    },
    identity: {
      alignItems: 'center',
      gap: s(10),
      marginTop: s(16),
      paddingBottom: s(12),
      paddingTop: s(8),
    },
    avatar: {
      alignItems: 'center',
      backgroundColor: palette.accent,
      borderRadius: s(42),
      height: s(84),
      justifyContent: 'center',
      width: s(84),
    },
    avatarText: {
      color: palette.onAccent,
      ...fonts.extraBold,
      fontSize: s.font(36),
    },
    shopName: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(22),
      textAlign: 'center',
    },
    emailRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(8),
      maxWidth: '100%',
    },
    email: {
      color: palette.muted,
      flexShrink: 1,
      ...fonts.regular,
      fontSize: s.font(15),
    },
    badge: {
      alignItems: 'center',
      backgroundColor: palette.tealSoft,
      borderRadius: 10,
      flexDirection: 'row',
      gap: s(4),
      paddingHorizontal: s(8),
      paddingVertical: s(3),
    },
    badgeText: {
      color: palette.tealDark,
      ...fonts.bold,
      fontSize: s.font(12),
    },
    stateBox: {
      alignItems: 'center',
      gap: s(16),
      marginTop: s(16),
      paddingVertical: s(32),
    },
    stateText: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(22),
      textAlign: 'center',
    },
    retryButton: {
      alignSelf: 'stretch',
    },
    staleMessage: {
      marginTop: s(8),
    },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      paddingHorizontal: s(16),
    },
    detailsCard: {
      marginTop: s(12),
    },
    actionsCard: {
      marginTop: s(16),
    },
  });
}
