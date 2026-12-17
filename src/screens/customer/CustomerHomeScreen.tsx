import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../../api/errors';
import { AmountCard } from '../../components/AmountCard';
import { Avatar } from '../../components/Avatar';
import { ChevronRightIcon, MapPinIcon, PhoneIcon, ScanIcon, SearchIcon } from '../../components/icons';
import { KaapyCreditCard } from '../../components/KaapyCreditCard';
import { KycBanner, useKycStatus } from '../../components/KycBanner';
import { KaapyScoreRow } from '../../components/KaapyScoreCard';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SecondaryButton } from '../../components/SecondaryButton';
import { NotificationBell } from '../../components/NotificationBell';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SectionLabel } from '../../components/SectionLabel';
import { Bone, BoneCard, BoneRows, Skeleton, SkeletonListFooter } from '../../components/Skeleton';
import { fetchCustomerKyc, fetchKhatas, fetchScore, fetchShops, type CustomerShop, type KaapyScore, type KhataList } from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import type { CustomerTabParamList, RootStackParamList } from '../../navigation';
import { fonts, palette, radius } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { formatDistance } from '../../utils/distance';
import { FadeIn, motion, ScalePressable } from '../../animations/motion';
import { formatPaise } from '../../utils/money';

type Props = CompositeScreenProps<
  BottomTabScreenProps<CustomerTabParamList, 'Shops'>,
  NativeStackScreenProps<RootStackParamList>
>;

const SEARCH_DEBOUNCE_MS = 300;
/** Past this, the nearest shop is not really "near you": the list is called All shops. */
const NEAR_LIMIT_METERS = 20000;

type ShopsState = {
  items: CustomerShop[];
  page: number;
  hasMore: boolean;
  sortedBy: 'distance' | 'name';
  /** The search these results are for. */
  search: string;
};

/**
 * The customer's first page: what they owe in total with a Pay button (or a
 * prompt to add their mobile number), their Kaapy credit in one line, their
 * score in one row, then every Kaapy shop, nearest first from their saved
 * location, searchable by name. Shops where they have a khata show its balance.
 * The bell (top right) opens Updates; Scan (middle of the tab bar) reads a shop's QR code.
 */
export function CustomerHomeScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { dataVersion, unreadCount } = useCustomerSession();
  const kyc = useKycStatus(fetchCustomerKyc, navigation);
  const [khatas, setKhatas] = useState<KhataList | null>(null);
  const [score, setScore] = useState<KaapyScore | null>(null);
  const [shops, setShops] = useState<ShopsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);
  /** Only the newest shops request may write its answer (typing fast sends several). */
  const latestRequest = useRef(0);

  const loadShops = useCallback(async (term: string) => {
    const request = ++latestRequest.current;
    try {
      const page = await fetchShops({ page: 1, search: term });
      if (request !== latestRequest.current) return;
      setShops({ hasMore: page.hasMore, items: page.items, page: 1, search: term, sortedBy: page.sortedBy });
      setError(null);
    } catch (loadError) {
      if (request === latestRequest.current) setError(friendlyErrorMessage(loadError, 'customerHome.loadFailed'));
    }
  }, []);

  const loadKhatas = useCallback(async () => {
    try {
      setKhatas(await fetchKhatas());
    } catch (loadError) {
      setError(friendlyErrorMessage(loadError, 'customerHome.loadFailed'));
    }
  }, []);

  // The score card is extra: when it cannot load, Home simply shows no card.
  const loadScore = useCallback(async () => {
    try {
      setScore(await fetchScore());
    } catch {
      // Keeps the last score, if any.
    }
  }, []);

  useEffect(() => {
    loadKhatas();
  }, [loadKhatas, dataVersion]);

  useEffect(() => {
    loadScore();
  }, [loadScore, dataVersion]);

  useEffect(() => {
    loadShops(search);
  }, [loadShops, search, dataVersion]);

  async function refresh() {
    setIsRefreshing(true);
    await Promise.all([loadKhatas(), loadScore(), loadShops(search)]);
    setIsRefreshing(false);
  }

  async function loadMore() {
    if (!shops?.hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    const request = latestRequest.current;
    try {
      const next = await fetchShops({ page: shops.page + 1, search: shops.search });
      if (request !== latestRequest.current) return;
      setShops((current) =>
        current
          ? {
              ...current,
              hasMore: next.hasMore,
              items: [...current.items, ...next.items.filter((item) => !current.items.some((old) => old.id === item.id))],
              page: next.page,
            }
          : current,
      );
    } catch {
      // Scrolling again retries.
    } finally {
      setIsLoadingMore(false);
    }
  }

  if (!shops) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View style={styles.content}>
          <ScreenHeader title={t('customerHome.shopsTitle')} />
          {error ? (
            <View style={styles.errorState}>
              <Text style={styles.empty}>{error}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={refresh} />
            </View>
          ) : (
            <Skeleton label={t('common.loading')} style={styles.skeleton}>
              {/* What they owe with Pay, Kaapy credit in a line, the score row, search, then shops. */}
              <BoneCard style={styles.skeletonCard}>
                <Bone width="35%" />
                <Bone height={38} width="50%" />
                <Bone height={54} round={radius.button} />
              </BoneCard>
              <BoneCard style={styles.skeletonCard}>
                <Bone width="30%" />
                <Bone height={16} width="75%" />
                <Bone height={8} round={4} />
              </BoneCard>
              <BoneCard style={styles.skeletonCard}>
                <Bone height={16} width="55%" />
              </BoneCard>
              <Bone height={48} round={radius.input} />
              <Bone height={11} width="30%" />
              <BoneRows count={5} />
            </Skeleton>
          )}
        </View>
      </SafeAreaView>
    );
  }

  // "Near you" only when the nearest shop really is near.
  const nearestMeters = shops.items[0]?.distanceMeters ?? null;
  const nearby = shops.sortedBy === 'distance' && nearestMeters !== null && nearestMeters <= NEAR_LIMIT_METERS;

  const header = (
    <View>
      <ScreenHeader
        right={<NotificationBell onPress={() => navigation.navigate('CustomerUpdates')} unread={unreadCount} />}
        title={t('customerHome.shopsTitle')}
      />

      {khatas?.needsPhone ? (
        <View style={styles.phoneCard}>
          <View style={styles.phoneIcon}>
            <PhoneIcon color={palette.accent} size={s(20)} />
          </View>
          <Text style={styles.phoneTitle}>{t('customerHome.needsPhoneTitle')}</Text>
          <Text style={styles.phoneBody}>{t('customerHome.needsPhoneBody')}</Text>
          <PrimaryButton label={t('customerHome.addPhone')} onPress={() => navigation.navigate('CustomerPhone')} />
        </View>
      ) : khatas ? (
        <AmountCard
          amount={formatPaise(khatas.totalDue)}
          label={khatas.totalDue > 0 ? t('customerHome.totalDue') : t('customerHome.oweNothing')}
          tone={khatas.totalDue > 0 ? 'due' : 'good'}
        >
          {khatas.totalAdvance > 0 ? (
            <Text style={styles.totalAdvance}>
              {t('customerHome.totalAdvance', { amount: formatPaise(khatas.totalAdvance) })}
            </Text>
          ) : null}
          {khatas.totalDue > 0 ? (
            <PrimaryButton
              label={t('customerKhatas.pay')}
              onPress={() => navigation.navigate('CustomerPay')}
              style={styles.payButton}
            />
          ) : null}
        </AmountCard>
      ) : null}

      <KycBanner kyc={kyc} onPress={() => navigation.navigate('CustomerKyc')} />

      {khatas ? (
        <KaapyCreditCard
          compact
          credit={khatas.credit}
          onKycNeeded={() => navigation.navigate('CustomerKyc')}
          onPay={() => navigation.navigate('CustomerPay')}
        />
      ) : null}

      {score ? <KaapyScoreRow onPress={() => navigation.navigate('CustomerScore')} score={score} /> : null}

      {error ? <Text style={styles.inlineError}>{error}</Text> : null}

      <View style={styles.search}>
        <SearchIcon color={palette.muted} size={s(20)} />
        <TextInput
          accessibilityLabel={t('customerHome.searchLabel')}
          autoCorrect={false}
          clearButtonMode="while-editing"
          onChangeText={setQuery}
          placeholder={t('customerHome.searchPlaceholder')}
          placeholderTextColor={palette.placeholder}
          returnKeyType="search"
          style={styles.searchInput}
          value={query}
        />
      </View>

      {shops.sortedBy === 'name' ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('CustomerLocation')}
          style={({ pressed }) => [styles.locationHint, pressed && styles.pressed]}
        >
          <MapPinIcon color={palette.accent} size={s(20)} />
          <Text style={styles.locationHintText}>{t('customerHome.shareLocationHint')}</Text>
          <ChevronRightIcon color={palette.accent} size={s(18)} />
        </Pressable>
      ) : null}

      <SectionLabel style={styles.sectionLabel}>
        {nearby ? t('customerHome.shopsNearYou') : t('customerHome.allShops')}
      </SectionLabel>
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <FlatList
        contentContainerStyle={styles.content}
        data={shops.items}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.empty}>
              {shops.search ? t('customerHome.noShopMatch', { search: shops.search }) : t('customerHome.noShops')}
            </Text>
            {shops.search ? (
              <SecondaryButton label={t('customerHome.clearSearch')} onPress={() => setQuery('')} />
            ) : (
              <PrimaryButton
                icon={<ScanIcon color={palette.onAccent} size={s(20)} />}
                label={t('customerKhatas.scan')}
                onPress={() => navigation.navigate('CustomerScan')}
              />
            )}
          </View>
        }
        ListFooterComponent={
          isLoadingMore ? <SkeletonListFooter label={t('common.loading')} /> : undefined
        }
        ListHeaderComponent={header}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={refresh} refreshing={isRefreshing} tintColor={palette.accent} />
        }
        renderItem={({ item, index }) => (
          <FadeIn delay={(Math.min(index, 8) + 1) * motion.stagger} distance={10}>
            <ShopRow
              onPress={() => navigation.navigate('CustomerShop', { shopId: item.id })}
              s={s}
              shop={item}
              styles={styles}
            />
          </FadeIn>
        )}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

export function balanceText(balance: number, t: (key: string) => string): string {
  if (balance > 0) return t('customerHome.youOwe');
  if (balance < 0) return t('customerHome.advance');
  return t('customerHome.settled');
}

function ShopRow({
  shop,
  onPress,
  s,
  styles,
}: {
  shop: CustomerShop;
  onPress: () => void;
  s: Scale;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation();
  const place = [shop.area, shop.city].filter(Boolean).join(', ');
  const distance = shop.distanceMeters === null ? null : formatDistance(shop.distanceMeters);
  const khata = shop.khata;
  const owes = (khata?.balance ?? 0) > 0;
  const status = khata ? balanceText(khata.balance, t) : null;

  return (
    <ScalePressable
      accessibilityLabel={[
        shop.name,
        place,
        distance ? t('customerHome.distanceA11y', { distance }) : null,
        khata ? `${status} ${formatPaise(khata.balance)}` : null,
      ]
        .filter(Boolean)
        .join('. ')}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Avatar fontSize={18} name={shop.name} size={40} tone={khata && owes ? 'accent' : 'teal'} />
      <View style={styles.rowCopy}>
        <Text numberOfLines={1} style={styles.rowTitle}>
          {shop.name}
        </Text>
        {place || distance ? (
          <Text numberOfLines={1} style={styles.rowMeta}>
            {[distance, place].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
      {khata ? (
        <View style={styles.rowAmountColumn}>
          <Text style={[styles.rowAmount, { color: owes ? palette.due : palette.teal }]}>
            {formatPaise(khata.balance)}
          </Text>
          <Text style={styles.rowStatus}>{status}</Text>
        </View>
      ) : null}
      <ChevronRightIcon color={palette.muted} size={s(18)} />
    </ScalePressable>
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
      paddingBottom: s(24),
      paddingHorizontal: s(20),
    },
    totalAdvance: {
      color: palette.tealDark,
      ...fonts.semiBold,
      fontSize: s.font(13),
      lineHeight: s.line(19),
    },
    payButton: {
      marginTop: s(6),
    },
    sectionLabel: {
      paddingBottom: s(2),
      paddingTop: s(2),
    },
    search: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(10),
      marginBottom: s(12),
      minHeight: s.line(48),
      paddingHorizontal: s(14),
    },
    searchInput: {
      alignSelf: 'stretch',
      color: palette.text,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(15),
      paddingVertical: s(9),
    },
    locationHint: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderColor: palette.accent,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      marginBottom: s(12),
      padding: s(13),
    },
    locationHintText: {
      color: palette.accent,
      flex: 1,
      ...fonts.semiBold,
      fontSize: s.font(14),
      lineHeight: s.line(20),
    },
    row: {
      alignItems: 'center',
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      paddingVertical: s(12),
    },
    pressed: {
      opacity: 0.7,
    },
    rowCopy: {
      flex: 1,
      gap: s(2),
    },
    rowTitle: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
    },
    rowMeta: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    rowAmountColumn: {
      alignItems: 'flex-end',
      gap: s(2),
    },
    rowAmount: {
      ...fonts.bold,
      fontSize: s.font(15),
    },
    rowStatus: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      paddingTop: s(24),
      textAlign: 'center',
    },
    emptyState: {
      gap: s(14),
      paddingBottom: s(24),
    },
    inlineError: {
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      marginBottom: s(12),
    },
    skeleton: {
      gap: s(12),
    },
    skeletonCard: {
      gap: s(8),
      padding: s(14),
    },
    errorState: {
      gap: s(12),
      paddingTop: s(16),
    },
    phoneCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(8),
      marginBottom: s(12),
      padding: s(14),
    },
    phoneIcon: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(20),
      height: s(40),
      justifyContent: 'center',
      width: s(40),
    },
    phoneTitle: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(17),
    },
    phoneBody: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginBottom: s(6),
    },
  });
}
