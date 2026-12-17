import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fetchShopKyc } from '../api/kyc';
import { useAuth } from '../auth';
import { usePopup } from '../components/Popup';
import { useKycStatus } from '../components/KycBanner';
import { FormMessage } from '../components/FormMessage';
import {
  BankIcon,
  ChevronRightIcon,
  GearIcon,
  LogOutIcon,
  MapPinIcon,
  MessageIcon,
  PencilIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  StoreIcon,
  WalletIcon,
} from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenHeader } from '../components/ScreenHeader';
import { Bone, BoneCircle, Skeleton } from '../components/Skeleton';
import { useComplaintCounts } from '../hooks/useComplaintCounts';
import type { ProfileScreenProps } from '../navigation';
import { useShop } from '../shop/ShopProvider';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { shopAddressSummary } from '../utils/address';
import { useTranslation } from 'react-i18next';
import { initialOf } from '../utils/grapheme';

type Props = ProfileScreenProps<'ProfileHome'>;

// The rows shown once the shop loads: QR code, KYC and address carry a value line.
const SKELETON_ROWS = [true, false, true, false, true, false, false];

export function ProfileScreen({ navigation }: Props) {
  const { logout } = useAuth();
  const { shop, status, error, isRefreshing, refresh } = useShop();
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const kyc = useKycStatus(fetchShopKyc, navigation);
  const complaintsWaiting = useComplaintCounts(navigation);

  const { showPopup } = usePopup();

  function confirmLogout() {
    showPopup({
      icon: 'logout',
      primary: { label: t('profile.logout'), onPress: logout },
      secondary: { label: t('common.cancel') },
      title: t('profile.logoutTitle'),
      tone: 'danger',
    });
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
          // The shop's avatar, name and email, then its rows (two of them show a value).
          <Skeleton label={t('profile.loading')}>
            <View style={styles.identitySkeleton}>
              <BoneCircle size={72} />
              <Bone height={15} width="45%" />
              <Bone width="55%" />
            </View>
            {SKELETON_ROWS.map((hasValue, index) => (
              <View key={index} style={styles.rowSkeleton}>
                <BoneCircle size={36} />
                <View style={styles.rowSkeletonText}>
                  <Bone height={15} width="50%" />
                  {hasValue ? <Bone width="70%" /> : null}
                </View>
              </View>
            ))}
          </Skeleton>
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
            {/* Most used first: the QR code customers scan, and getting paid. */}
            <ProfileRow
              icon={QrCodeIcon}
              label={t('profile.shopQr')}
              onPress={() => navigation.navigate('ShopQr')}
              s={s}
              value={t('profile.shopQrValue')}
            />
            <ProfileRow icon={WalletIcon} label={t('profile.withdraw')} onPress={() => navigation.navigate('Withdraw')} s={s} />
            <ProfileRow
              badge={complaintsWaiting}
              icon={MessageIcon}
              label={t('complaint.listTitle')}
              onPress={() => navigation.navigate('ShopComplaints')}
              s={s}
              value={complaintsWaiting > 0 ? t('complaint.waiting', { count: complaintsWaiting }) : undefined}
            />
            <ProfileRow
              icon={ShieldCheckIcon}
              label={t('kyc.title')}
              onPress={() => navigation.navigate('Kyc')}
              s={s}
              value={kyc ? t(`kyc.status.${kyc.status}`) : undefined}
            />
            <ProfileRow icon={BankIcon} label={t('profile.bankAccount')} onPress={() => navigation.navigate('BankAccount')} s={s} />
            <ProfileRow
              accessibilityHint={t('profile.addressHint')}
              icon={MapPinIcon}
              label={t('profile.address')}
              onPress={() => navigation.navigate('ShopAddress')}
              s={s}
              value={address ?? t('profile.addAddress')}
            />
            <ProfileRow icon={StoreIcon} label={t('profile.editShop')} onPress={() => navigation.navigate('EditShop')} s={s} />
            <ProfileRow
              icon={PencilIcon}
              label={t('profile.changePassword')}
              onPress={() => navigation.navigate('ChangePassword')}
              s={s}
            />
          </>
        ) : null}
        <ProfileRow icon={GearIcon} label={t('profile.settings')} onPress={() => navigation.navigate('Settings')} s={s} />
        <ProfileRow danger icon={LogOutIcon} label={t('profile.logout')} onPress={confirmLogout} s={s} />
      </ScrollView>
    </SafeAreaView>
  );
}

/** A list row: an icon, the title with its value (muted) under it, a gold count (badge), a chevron on the right. */
function ProfileRow({
  icon: Icon,
  label,
  value,
  onPress,
  danger,
  badge,
  accessibilityHint,
  s,
}: {
  icon: typeof QrCodeIcon;
  label: string;
  value?: string;
  onPress: () => void;
  danger?: boolean;
  badge?: number;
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
      <View style={[styles.icon, danger && styles.iconDanger]}>
        <Icon color={danger ? palette.danger : palette.accent} size={s(20)} />
      </View>
      <View style={styles.copy}>
        <Text style={danger ? styles.labelDanger : styles.label}>{label}</Text>
        {value ? <Text style={styles.value}>{value}</Text> : null}
      </View>
      {badge && badge > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 99 ? '99+' : String(badge)}</Text>
        </View>
      ) : null}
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
    icon: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(18),
      height: s(36),
      justifyContent: 'center',
      width: s(36),
    },
    iconDanger: {
      backgroundColor: palette.dangerSoft,
    },
    badge: {
      alignItems: 'center',
      backgroundColor: palette.gold,
      borderRadius: s(12),
      justifyContent: 'center',
      minWidth: s(24),
      paddingHorizontal: s(6),
      paddingVertical: s(2),
    },
    badgeText: {
      color: palette.onGold,
      ...fonts.bold,
      fontSize: s.font(13),
    },
    copy: {
      flex: 1,
      gap: s(2),
    },
    label: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(16),
      lineHeight: s.line(22),
    },
    labelDanger: {
      color: palette.danger,
      ...fonts.bold,
      fontSize: s.font(16),
      lineHeight: s.line(22),
    },
    value: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(20),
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
      fontSize: s.font(13),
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
      fontSize: s.font(13),
    },
    identitySkeleton: {
      alignItems: 'center',
      gap: s(8),
      marginBottom: s(12),
    },
    rowSkeleton: {
      alignItems: 'center',
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      paddingVertical: s(14),
    },
    rowSkeletonText: {
      flex: 1,
      gap: s(6),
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
