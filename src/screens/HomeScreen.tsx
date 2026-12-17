import { useCallback, useEffect, useState } from 'react';
import {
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

import { FadeIn, motion, ScalePressable } from '../animations/motion';
import { PopOnChange } from '../animations/PopOnChange';
import { AmountCard } from '../components/AmountCard';
import { AmountCardSkeleton } from '../components/AmountCardSkeleton';
import { Avatar } from '../components/Avatar';
import { fetchKhataRequests, onKhataRequestsChanged } from '../api/khataRequests';
import { fetchShopKyc } from '../api/kyc';
import { GettingStartedCard, useGettingStarted, type SetupStepKey } from '../components/GettingStarted';
import { KycBanner, useKycStatus } from '../components/KycBanner';
import { ChevronRightIcon, MessageIcon, QrCodeIcon, SearchIcon, UserPlusIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { useComplaintCounts } from '../hooks/useComplaintCounts';
import { useCustomers, type CustomerFilter, type CustomerSummary } from '../hooks/useCustomers';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useShopProfile } from '../hooks/useShopProfile';
import type { CustomersScreenProps } from '../navigation';
import { ShopWelcome, useShopWelcome } from '../components/ShopWelcome';
import { BoneRows, Skeleton, SkeletonListFooter } from '../components/Skeleton';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { t } from '../i18n';
import { relativeDayShort } from '../utils/datetime';
import { formatPaise } from '../utils/money';

type Props = CustomersScreenProps<'Home'>;

const SEARCH_DEBOUNCE_MS = 300;
const SKELETON_ROWS = 6;

const FILTERS: { value: CustomerFilter; labelKey: string; a11yKey: string }[] = [
  { a11yKey: 'home.showAll', labelKey: 'home.filterAll', value: 'all' },
  { a11yKey: 'home.showDue', labelKey: 'home.filterDue', value: 'due' },
  { a11yKey: 'home.showSettled', labelKey: 'home.filterSettled', value: 'settled' },
];

function dueSummary(withDues: number, total: number): string {
  if (total === 0) return t('home.noCustomers');
  if (withDues === 0) return t('home.allSettled');
  return t('home.dueSummary', { count: total, withDues });
}

/** Khata requests waiting for this shop: checked whenever Home comes into view, and after one is answered. */
function usePendingRequestCount(navigation: Props['navigation']): number {
  const [count, setCount] = useState(0);
  const load = useCallback(() => {
    fetchKhataRequests()
      .then((list) => setCount(list.pendingCount))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    load();
    return navigation.addListener('focus', load);
  }, [load, navigation]);
  useEffect(() => onKhataRequestsChanged(load), [load]);
  return count;
}

export function HomeScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  useTranslation();
  const { shopName } = useShopProfile();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const search = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);
  const list = useCustomers({ filter, search });
  const { customers, summary, status } = list;

  const pendingRequests = usePendingRequestCount(navigation);
  const complaintsWaiting = useComplaintCounts(navigation);
  const kyc = useKycStatus(fetchShopKyc, navigation);
  const setup = useGettingStarted(
    { kyc, pendingRequests, totalCustomers: summary ? summary.totalCustomers : null },
    navigation,
  );
  const welcome = useShopWelcome(summary ? summary.totalCustomers : null);

  const isFiltered = search.length > 0 || filter !== 'all';
  const openLedger = (customerId: string) => navigation.navigate('Ledger', { customerId });
  const showQr = () => navigation.navigate('ShopQr');

  function openStep(key: SetupStepKey) {
    if (key === 'qr') showQr();
    else if (key === 'accept') {
      if (pendingRequests > 0) navigation.navigate('KhataRequests');
      else showQr();
    } else if (key === 'entry') {
      if (customers[0]) openLedger(customers[0].id);
      else showQr();
    } else if (key === 'kyc') navigation.navigate('Kyc');
    else navigation.navigate('BankAccount');
  }

  function renderCustomer({ item, index }: { item: CustomerSummary; index: number }) {
    const isLast = index === customers.length - 1;
    const activity = item.lastActivity ? relativeDayShort(item.lastActivity) : t('home.noEntries');
    const rowLabel =
      item.shopBalance > 0
        ? t('home.rowDue', { amount: formatPaise(item.shopBalance), name: item.name })
        : item.shopBalance < 0
          ? t('home.rowAdvance', { amount: formatPaise(item.shopBalance), name: item.name })
          : t('home.rowSettled', { name: item.name });

    return (
      <FadeIn delay={Math.min(index, 8) * motion.stagger} distance={12}>
      <ScalePressable
        accessibilityHint={t('home.openKhata')}
        accessibilityLabel={rowLabel}
        accessibilityRole="button"
        onPress={() => openLedger(item.id)}
        scaleTo={0.98}
        style={({ pressed }) => [styles.row, !isLast && styles.rowDivider, pressed && styles.pressed]}
      >
        <Avatar name={item.name} tone={item.tone} />
        <View style={styles.rowCopy}>
          <Text numberOfLines={1} style={styles.rowName}>
            {item.name}
          </Text>
          <Text style={styles.rowDate}>{activity}</Text>
        </View>
        {item.shopBalance === 0 ? (
          <Text style={styles.settled}>{t('home.settled')}</Text>
        ) : (
          <View style={styles.rowAmountColumn}>
            <Text style={[styles.rowAmount, item.shopBalance < 0 && styles.rowAmountAdvance]}>
              {formatPaise(item.shopBalance)}
            </Text>
            <Text style={styles.rowMeta}>{item.shopBalance > 0 ? t('home.due') : t('home.advance')}</Text>
          </View>
        )}
      </ScalePressable>
      </FadeIn>
    );
  }

  const header = (
    <View>
      {/* The shop's name and avatar open its QR code, like PhonePe's avatar. */}
      <FadeIn distance={12}>
        <ScalePressable
          accessibilityHint={t('home.openQr')}
          accessibilityRole="button"
          onPress={showQr}
          scaleTo={0.98}
          style={({ pressed }) => [styles.bar, pressed && styles.pressed]}
        >
          <View>
            <Avatar name={shopName} tone="solid" />
            <View style={styles.qrBadge}>
              <QrCodeIcon color={palette.onGold} size={s(11)} />
            </View>
          </View>
          <View style={styles.barCopy}>
            <Text accessibilityRole="header" numberOfLines={1} style={styles.shopName}>
              {shopName}
            </Text>
            <Text style={styles.eyebrow}>{t('home.eyebrow')}</Text>
          </View>
        </ScalePressable>
      </FadeIn>

      <FadeIn delay={motion.stagger} from="scale">
        {summary ? (
          <PopOnChange value={summary.totalDue}>
            <AmountCard amount={formatPaise(summary.totalDue)} label={t('home.totalDue')} tone="due">
              <View style={styles.pill}>
                <Text style={styles.pillText}>{dueSummary(summary.customersWithDue, summary.totalCustomers)}</Text>
              </View>
            </AmountCard>
          </PopOnChange>
        ) : (
          <AmountCardSkeleton label={t('home.totalDue')} loadingLabel={t('home.loading')} />
        )}
      </FadeIn>

      {/* The Get started list has KYC as a step, so the banner shows only without it. */}
      {setup.steps ? null : <KycBanner kyc={kyc} onPress={() => navigation.navigate('Kyc')} />}

      {pendingRequests > 0 ? (
        <FadeIn distance={12}>
        <ScalePressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('KhataRequests')}
          scaleTo={0.98}
          style={({ pressed }) => [styles.requestsBanner, pressed && styles.pressed]}
        >
          <View style={styles.requestsIcon}>
            <UserPlusIcon color={palette.onAccent} size={s(20)} />
          </View>
          <Text style={styles.requestsText}>{t('home.khataRequests', { count: pendingRequests })}</Text>
          <ChevronRightIcon color={palette.accent} size={s(18)} />
        </ScalePressable>
        </FadeIn>
      ) : null}

      {/* Customers' complaints waiting for an answer (shops get no push, so it shows here). */}
      {complaintsWaiting > 0 ? (
        <FadeIn distance={12}>
        <ScalePressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('ShopComplaints')}
          scaleTo={0.98}
          style={({ pressed }) => [styles.complaintsBanner, pressed && styles.pressed]}
        >
          <View style={styles.complaintsIcon}>
            <MessageIcon color={palette.onGold} size={s(18)} />
          </View>
          <Text style={styles.complaintsText}>{t('complaint.homeBanner', { count: complaintsWaiting })}</Text>
          <ChevronRightIcon color={palette.onGold} size={s(18)} />
        </ScalePressable>
        </FadeIn>
      ) : null}

      {setup.steps ? <GettingStartedCard onHide={setup.hide} onStep={openStep} steps={setup.steps} /> : null}

      <FadeIn delay={motion.stagger * 2} distance={12}>
      <View style={styles.search}>
        <SearchIcon color={palette.muted} size={s(20)} />
        <TextInput
          accessibilityLabel={t('home.searchLabel')}
          autoCorrect={false}
          clearButtonMode="while-editing"
          onChangeText={setQuery}
          placeholder={t('home.searchPlaceholder')}
          placeholderTextColor={palette.placeholder}
          returnKeyType="search"
          style={styles.searchInput}
          value={query}
        />
      </View>
      </FadeIn>

      <FadeIn delay={motion.stagger * 3} distance={12}>
      <View accessibilityRole="tablist" style={styles.chips}>
        {FILTERS.map((option) => {
          const isActive = option.value === filter;
          return (
            <Pressable
              key={option.value}
              accessibilityLabel={t(option.a11yKey)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              hitSlop={4}
              onPress={() => setFilter(option.value)}
              style={({ pressed }) => [styles.chip, isActive && styles.chipActive, pressed && styles.pressed]}
            >
              <Text style={[styles.chipLabel, isActive && styles.chipLabelActive]}>
                {t(option.labelKey)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      </FadeIn>
    </View>
  );

  let emptyState;
  if (status === 'loading') {
    emptyState = (
      <Skeleton label={t('home.loading')}>
        <BoneRows count={SKELETON_ROWS} />
      </Skeleton>
    );
  } else if (status === 'error') {
    emptyState = (
      <View style={styles.state}>
        <Text style={styles.stateText}>{list.error ?? t('home.loadFailed')}</Text>
        <PrimaryButton label={t('common.tryAgain')} onPress={list.retry} style={styles.stateButton} />
      </View>
    );
  } else if (isFiltered) {
    emptyState = (
      <Text style={styles.stateText}>
        {search ? t('home.noMatch', { search }) : t('home.emptyFilter')}
      </Text>
    );
  } else {
    emptyState = (
      <View style={styles.state}>
        <Text style={styles.stateTitle}>{t('home.emptyTitle')}</Text>
        <Text style={styles.stateText}>{t('home.emptyText')}</Text>
        {/* A new shop's one labelled way to its QR code (later: the shop's name at the top, or Profile). */}
        <PrimaryButton
          icon={<QrCodeIcon color={palette.onAccent} size={s(20)} />}
          label={t('home.showQr')}
          onPress={showQr}
          style={styles.stateButton}
        />
      </View>
    );
  }

  const footer = list.isLoadingMore ? (
    <SkeletonListFooter label={t('home.loadingMore')} />
  ) : list.loadMoreError ? (
    <Pressable accessibilityRole="button" onPress={list.loadMore} style={styles.footer}>
      <Text style={styles.footerError}>{t('home.loadMoreFailed')}</Text>
    </Pressable>
  ) : undefined;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <FlatList
        contentContainerStyle={styles.listContent}
        data={status === 'ready' ? customers : []}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(customer) => customer.id}
        ListEmptyComponent={emptyState}
        ListFooterComponent={footer}
        ListHeaderComponent={header}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            colors={[palette.accent]}
            onRefresh={list.refresh}
            refreshing={list.isRefreshing}
            tintColor={palette.accent}
          />
        }
        renderItem={renderCustomer}
        showsVerticalScrollIndicator={false}
      />

      <ShopWelcome onDone={welcome.done} visible={welcome.show} />
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    listContent: {
      flexGrow: 1,
      paddingBottom: s(24),
      paddingHorizontal: s(20),
    },
    // Design .bar: shop avatar, then the shop name (20px bold) with a muted line under it.
    bar: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(10),
      minHeight: s(46),
      paddingBottom: s(12),
      paddingTop: s(8),
    },
    barCopy: {
      flex: 1,
    },
    qrBadge: {
      alignItems: 'center',
      backgroundColor: palette.gold,
      borderColor: palette.background,
      borderRadius: s(10),
      borderWidth: 2,
      bottom: -s(3),
      height: s(20),
      justifyContent: 'center',
      position: 'absolute',
      right: -s(3),
      width: s(20),
    },
    shopName: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(20),
      lineHeight: s.line(26),
    },
    eyebrow: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    // Design .cash: green tint card with a green border.
    requestsBanner: {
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
    // Gold: something to answer, compact.
    complaintsBanner: {
      alignItems: 'center',
      backgroundColor: palette.goldSoft,
      borderColor: palette.gold,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(10),
      marginBottom: s(12),
      paddingHorizontal: s(13),
      paddingVertical: s(10),
    },
    complaintsIcon: {
      alignItems: 'center',
      backgroundColor: palette.gold,
      borderRadius: s(15),
      height: s(30),
      justifyContent: 'center',
      width: s(30),
    },
    complaintsText: {
      color: palette.onGold,
      flex: 1,
      ...fonts.bold,
      fontSize: s.font(14),
      lineHeight: s.line(20),
    },
    requestsIcon: {
      alignItems: 'center',
      backgroundColor: palette.accent,
      borderRadius: s(18),
      height: s(36),
      justifyContent: 'center',
      width: s(36),
    },
    requestsText: {
      color: palette.accent,
      flex: 1,
      ...fonts.bold,
      fontSize: s.font(15),
      lineHeight: s.line(21),
    },
    pill: {
      alignSelf: 'flex-start',
      backgroundColor: palette.surface,
      borderRadius: radius.pill,
      paddingHorizontal: s(10),
      paddingVertical: s(5),
    },
    pillText: {
      color: palette.text,
      ...fonts.medium,
      fontSize: s.font(13),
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
      color: palette.text,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(15),
      alignSelf: 'stretch',
      paddingVertical: s(6),
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: s(8),
      marginBottom: s(6),
    },
    chip: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: s(38),
      paddingHorizontal: s(14),
      paddingVertical: s(7),
    },
    chipActive: {
      backgroundColor: palette.accentSoft,
      borderColor: palette.accent,
    },
    chipLabel: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(13),
    },
    chipLabelActive: {
      color: palette.accent,
    },
    // Design .r: avatar, name and a muted line, amount on the right.
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
      paddingVertical: s(12),
    },
    rowDivider: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
    },
    pressed: {
      opacity: 0.7,
    },
    rowCopy: {
      flex: 1,
      gap: s(2),
    },
    rowName: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
    },
    rowDate: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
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
      color: palette.due,
      ...fonts.bold,
      fontSize: s.font(15),
    },
    rowAmountAdvance: {
      color: palette.teal,
    },
    settled: {
      color: palette.teal,
      ...fonts.bold,
      fontSize: s.font(15),
    },
    state: {
      alignItems: 'center',
      gap: s(12),
      paddingTop: s(32),
    },
    stateTitle: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(18),
    },
    stateText: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      paddingVertical: s(8),
      textAlign: 'center',
    },
    stateButton: {
      alignSelf: 'stretch',
    },
    footer: {
      alignItems: 'center',
      paddingVertical: s(16),
    },
    footerError: {
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      textAlign: 'center',
    },
  });
}
