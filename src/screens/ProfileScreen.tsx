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
import { ChevronRightIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenHeader } from '../components/ScreenHeader';
import type { ProfileStackParamList } from '../navigation';
import { useShop } from '../shop/ShopProvider';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { shopAddressSummary } from '../utils/address';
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
        <ScreenHeader title={t('profile.title')} />

        {shop ? (
          <View style={styles.identity}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initialOf(shop.shopName)}</Text>
            </View>
            <View style={styles.nameRow}>
              <Text numberOfLines={2} style={styles.shopName}>
                {shop.shopName}
              </Text>
              {shop.isGmailVerify ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{t('profile.verified')}</Text>
                </View>
              ) : null}
            </View>
            <Text numberOfLines={1} style={styles.email}>
              {shop.gmail}
            </Text>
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
          <>
            <ProfileRow
              accessibilityHint={t('profile.addressHint')}
              label={t('profile.address')}
              onPress={() => navigation.navigate('ShopAddress')}
              s={s}
              value={address ?? t('profile.addAddress')}
            />
            <ProfileRow label={t('profile.editShop')} onPress={() => navigation.navigate('EditShop')} s={s} />
            <ProfileRow
              label={t('profile.changePassword')}
              onPress={() => navigation.navigate('ChangePassword')}
              s={s}
            />
            <ProfileRow label={t('profile.bankAccount')} onPress={() => navigation.navigate('BankAccount')} s={s} />
          </>
        ) : null}
        <ProfileRow label={t('profile.settings')} onPress={() => navigation.navigate('Settings')} s={s} />
        <ProfileRow danger label={t('profile.logout')} onPress={confirmLogout} s={s} />
      </ScrollView>
    </SafeAreaView>
  );
}

/** A design-board list row (.tg): label (and value) on the left, a chevron on the right. */
function ProfileRow({
  label,
  value,
  onPress,
  danger,
  accessibilityHint,
  s,
}: {
  label: string;
  value?: string;
  onPress: () => void;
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
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.copy}>
        <Text style={value ? styles.labelSmall : danger ? styles.labelDanger : styles.label}>
          {label}
        </Text>
        {value ? <Text style={styles.value}>{value}</Text> : null}
      </View>
      {danger ? null : <ChevronRightIcon color={palette.muted} size={s(18)} />}
    </Pressable>
  );
}

function rowStyles(s: Scale) {
  return StyleSheet.create({
    row: {
      alignItems: 'center',
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      paddingVertical: s(14),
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
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(21),
    },
    labelDanger: {
      color: palette.danger,
      ...fonts.bold,
      fontSize: s.font(15),
      lineHeight: s.line(21),
    },
    labelSmall: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
    },
    value: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
      lineHeight: s.line(21),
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
      paddingTop: s(4),
    },
    identity: {
      alignItems: 'center',
      marginBottom: s(12),
    },
    avatar: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(36),
      height: s(72),
      justifyContent: 'center',
      marginBottom: s(8),
      width: s(72),
    },
    avatarText: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(30),
    },
    nameRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(6),
      justifyContent: 'center',
      maxWidth: '100%',
    },
    shopName: {
      color: palette.text,
      flexShrink: 1,
      ...fonts.bold,
      fontSize: s.font(15),
      lineHeight: s.line(21),
      textAlign: 'center',
    },
    email: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
      marginTop: s(2),
    },
    badge: {
      backgroundColor: palette.accentSoft,
      borderRadius: radius.pill,
      paddingHorizontal: s(7),
      paddingVertical: s(2),
    },
    badgeText: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(10),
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
      marginBottom: s(8),
    },
  });
}
