import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../../api/errors';
import { Avatar } from '../../components/Avatar';
import { ChevronRightIcon, MapPinIcon, PhoneIcon, ScanIcon, SearchIcon } from '../../components/icons';
import { KaapyCreditCard } from '../../components/KaapyCreditCard';
import { KaapyScoreCard } from '../../components/KaapyScoreCard';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SectionLabel } from '../../components/SectionLabel';
import { fetchKhatas, fetchScore, fetchShops, type CustomerShop, type KaapyScore, type KhataList } from '../../customer/api';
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

type ShopsState = {
  items: CustomerShop[];
  page: number;
  hasMore: boolean;
  sortedBy: 'distance' | 'name';
  /** The search these results are for. */
  search: string;
};

/**
 * The customer's first page: what they owe in total (or a prompt to add their
 * mobile number), then every Kaapy shop, nearest first from their saved
 * location, searchable by name. Shops where they have a khata show its balance.
 * Scan (top right) reads a shop's QR code to ask it for a khata.
 */
export function CustomerHomeScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { dataVersion } = useCustomerSession();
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
            <ActivityIndicator accessibilityLabel={t('common.loading')} color={palette.accent} style={styles.loading} />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const header = (
    <View>
      <ScreenHeader
        right={
          <Pressable
            accessibilityHint={t('customerHome.scanHint')}
            accessibilityRole="button"
            hitSlop={6}
            onPress={() => navigation.navigate('CustomerScan')}
            style={({ pressed }) => [styles.scanButton, pressed && styles.pressed]}
          >
            <ScanIcon color={palette.onAccent} size={s(18)} />
            <Text style={styles.scanText}>{t('customerHome.scan')}</Text>
          </Pressable>
        }
        title={t('customerHome.shopsTitle')}
      />

      {khatas ? <KaapyCreditCard credit={khatas.credit} onPay={() => navigation.navigate('CustomerPay')} /> : null}

      {score ? <KaapyScoreCard onPress={() => navigation.navigate('CustomerScore')} score={score} /> : null}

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
        <View accessible style={styles.totalCard}>
          <Text style={styles.totalLabel}>{t('customerHome.totalDue')}</Text>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[styles.totalAmount, khatas.totalDue === 0 ? styles.totalSettled : null]}
          >
            {formatPaise(khatas.totalDue)}
          </Text>
          {khatas.totalAdvance > 0 ? (
            <Text style={styles.totalAdvance}>
              {t('customerHome.totalAdvance', { amount: formatPaise(khatas.totalAdvance) })}
            </Text>
          ) : null}
        </View>
      ) : null}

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
        {shops.sortedBy === 'distance' ? t('customerHome.shopsNearYou') : t('customerHome.allShops')}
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
          <Text style={styles.empty}>
            {shops.search ? t('customerHome.noShopMatch', { search: shops.search }) : t('customerHome.noShops')}
          </Text>
        }
        ListFooterComponent={
          isLoadingMore ? (
            <ActivityIndicator accessibilityLabel={t('common.loading')} color={palette.accent} style={styles.loading} />
          ) : undefined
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
    scanButton: {
      alignItems: 'center',
      backgroundColor: palette.accent,
      borderRadius: radius.pill,
      flexDirection: 'row',
      gap: s(6),
      minHeight: s(36),
      paddingHorizontal: s(14),
    },
    scanText: {
      color: palette.onAccent,
      ...fonts.semiBold,
      fontSize: s.font(13),
    },
    totalCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      marginBottom: s(12),
      padding: s(14),
    },
    totalLabel: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
    },
    totalAmount: {
      color: palette.due,
      ...fonts.extraBold,
      fontSize: s.font(38),
      marginTop: s(2),
    },
    totalSettled: {
      color: palette.teal,
    },
    totalAdvance: {
      color: palette.teal,
      ...fonts.semiBold,
      fontSize: s.font(13),
      marginTop: s(2),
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
      fontSize: s.font(12),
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
      fontSize: s.font(12),
    },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      paddingVertical: s(24),
      textAlign: 'center',
    },
    inlineError: {
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      marginBottom: s(12),
    },
    loading: {
      marginTop: s(32),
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
