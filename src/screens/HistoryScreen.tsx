import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { onCustomersChanged } from '../api/customerEvents';
import { friendlyErrorMessage } from '../api/errors';
import { fetchShopHistory, type ShopHistoryFilter, type ShopHistoryItem } from '../api/history';
import { FadeIn, motion, ScalePressable } from '../animations/motion';
import { Chips } from '../components/Chips';
import { ScreenHeader } from '../components/ScreenHeader';
import { ArrowDownLeftIcon, ArrowUpRightIcon, BankIcon, WalletIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { Bone, BoneRows, Skeleton, SkeletonListFooter } from '../components/Skeleton';
import {
  fetchCustomerHistory,
  fetchKhatas,
  type CustomerHistoryFilter,
  type CustomerHistoryItem,
} from '../customer/api';
import { useCustomerSession } from '../customer/CustomerSession';
import { t as translate } from '../i18n';
import type { CustomerTabParamList, MainTabScreenProps, RootStackParamList } from '../navigation';
import { entryColors, fonts, palette, radius, raisesBalance } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatIstTime, istDayKey, istDayLabel } from '../utils/datetime';
import { customerEntryTitle, shopEntryTitle } from '../utils/entryText';
import { formatPaise } from '../utils/money';
import { paymentSplitLine } from './customer/CustomerPaymentsScreen';

/**
 * History: every money movement, newest first, for the shop or the customer,
 * grouped by India-time day. Pages load as the list nears its end.
 */

type HistoryIcon = 'out' | 'in' | 'interest' | 'bank' | 'wallet';

/**
 * One row as drawn. Line 1: who or what (`title`). Line 2: what happened
 * (`kind`, e.g. "You gave", in the row's colour) and `detail` (note, time).
 * The icon sits in a circle tinted with `soft`.
 */
export type HistoryRowData = {
  title: string;
  kind?: string;
  detail: string;
  amount: number;
  color: string;
  /** The icon circle's tint (defaults to the brand's soft green). */
  soft?: string;
  icon: HistoryIcon;
  onPress?: () => void;
};

/** A page with the side's two all-time totals: money that raised what is owed, and money in. */
type HistoryPage<Item> = { items: Item[]; nextCursor: string | null; totals: { out: number; in: number } };

type FeedState<Item> = {
  items: Item[];
  totals: { out: number; in: number } | null;
  nextCursor: string | null;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  isRefreshing: boolean;
  isLoadingMore: boolean;
  loadMoreError: string | null;
};

function emptyFeed<Item>(totals: FeedState<Item>['totals'] = null): FeedState<Item> {
  return {
    error: null,
    isLoadingMore: false,
    isRefreshing: false,
    items: [],
    loadMoreError: null,
    nextCursor: null,
    status: 'loading',
    totals,
  };
}

/** Loads one filter's history from the start, and further pages with nextCursor. */
function useHistoryFeed<Item extends { id: string }, Filter extends string>(
  fetchPage: (filter: Filter, cursor: string | null) => Promise<HistoryPage<Item>>,
  filter: Filter,
) {
  const [state, setState] = useState<FeedState<Item>>(() => emptyFeed());
  // Ignores responses from an older load (another filter, or a refresh that raced a newer one).
  const generation = useRef(0);
  const loadingMore = useRef(false);

  const load = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent') => {
      const current = ++generation.current;
      loadingMore.current = false;
      if (mode === 'refresh') setState((previous) => ({ ...previous, isRefreshing: true }));
      try {
        const page = await fetchPage(filter, null);
        if (current !== generation.current) return;
        setState({
          error: null,
          isLoadingMore: false,
          isRefreshing: false,
          items: page.items,
          loadMoreError: null,
          nextCursor: page.nextCursor,
          status: 'ready',
          totals: page.totals,
        });
      } catch (error) {
        if (current !== generation.current) return;
        const message = friendlyErrorMessage(error, 'history.loadFailed');
        setState((previous) => ({
          ...previous,
          error: message,
          isRefreshing: false,
          // A failed refresh keeps what's already on screen.
          status: previous.status === 'ready' ? 'ready' : 'error',
        }));
      }
    },
    [fetchPage, filter],
  );

  // A new filter starts over (the all-time totals stay while it loads).
  useEffect(() => {
    setState((previous) => emptyFeed(previous.totals));
    load('initial');
  }, [load]);

  const loadMore = useCallback(async () => {
    if (state.status !== 'ready' || !state.nextCursor || loadingMore.current || state.isRefreshing) return;
    loadingMore.current = true;
    const current = generation.current;
    const cursor = state.nextCursor;
    setState((previous) => ({ ...previous, isLoadingMore: true, loadMoreError: null }));
    try {
      const page = await fetchPage(filter, cursor);
      if (current !== generation.current) return;
      setState((previous) => {
        const seen = new Set(previous.items.map((item) => item.id));
        return {
          ...previous,
          isLoadingMore: false,
          items: [...previous.items, ...page.items.filter((item) => !seen.has(item.id))],
          nextCursor: page.nextCursor,
          totals: page.totals,
        };
      });
    } catch (error) {
      if (current !== generation.current) return;
      setState((previous) => ({
        ...previous,
        isLoadingMore: false,
        loadMoreError: friendlyErrorMessage(error, 'history.loadMoreFailed'),
      }));
    } finally {
      if (current === generation.current) loadingMore.current = false;
    }
  }, [fetchPage, filter, state.isRefreshing, state.nextCursor, state.status]);

  const retry = useCallback(() => {
    setState((previous) => ({ ...emptyFeed(previous.totals) }));
    load('initial');
  }, [load]);

  return { ...state, loadMore, reload: () => load('silent'), refresh: () => load('refresh'), retry };
}

type DaySection<Item> = { key: string; title: string; data: Item[] };

/** Items are newest first, so each IST day's group is contiguous. */
function groupByDay<Item extends { at: string }>(items: Item[]): DaySection<Item>[] {
  const sections: DaySection<Item>[] = [];
  for (const item of items) {
    const key = istDayKey(item.at);
    const last = sections[sections.length - 1];
    if (last?.key === key) last.data.push(item);
    else sections.push({ data: [item], key, title: istDayLabel(key) });
  }
  return sections;
}

type HistoryViewProps<Item extends { id: string; at: string }, Filter extends string> = {
  filters: { value: Filter; labelKey: string; emptyKey: string }[];
  fetchPage: (filter: Filter, cursor: string | null) => Promise<HistoryPage<Item>>;
  /** Labels of the two totals cards: money that raised what is owed, then money in. */
  totalLabels: [string, string];
  toRow: (item: Item) => HistoryRowData;
  /** Changing it reloads from the start, quietly (the tab came back into view, or data changed). */
  reloadKey: string | number;
};

export function HistoryView<Item extends { id: string; at: string }, Filter extends string>({
  fetchPage,
  filters,
  reloadKey,
  toRow,
  totalLabels,
}: HistoryViewProps<Item, Filter>) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const [filterIndex, setFilterIndex] = useState(0);
  const filter = filters[filterIndex];
  const feed = useHistoryFeed(fetchPage, filter.value);
  const sections = useMemo(() => groupByDay(feed.items), [feed.items]);

  const reload = useRef(feed.reload);
  reload.current = feed.reload;
  const firstKey = useRef(reloadKey);
  useEffect(() => {
    if (firstKey.current === reloadKey) return;
    firstKey.current = reloadKey;
    reload.current();
  }, [reloadKey]);

  const header = (
    <View>
      <ScreenHeader title={t('history.title')} />
      {feed.totals ? (
        <FadeIn delay={motion.stagger} from="scale">
          <Text style={styles.totalsCaption}>{t('history.allTime')}</Text>
          <View style={styles.totals}>
          <View accessible style={styles.totalCard}>
            <Text style={styles.totalLabel}>{totalLabels[0]}</Text>
            <Text style={[styles.totalAmount, { color: palette.due }]}>{formatPaise(feed.totals.out)}</Text>
          </View>
          <View accessible style={styles.totalCard}>
            <Text style={styles.totalLabel}>{totalLabels[1]}</Text>
            <Text style={[styles.totalAmount, { color: palette.teal }]}>{formatPaise(feed.totals.in)}</Text>
          </View>
          </View>
        </FadeIn>
      ) : null}
      <Chips labels={filters.map((option) => t(option.labelKey))} onSelect={setFilterIndex} selected={filterIndex} />
    </View>
  );

  let emptyState: ReactNode;
  if (feed.status === 'loading') {
    // A day header and entry rows, like the list it turns into.
    emptyState = (
      <Skeleton label={t('common.loading')}>
        <View style={styles.dayHeaderSkeleton}>
          <Bone width="25%" />
        </View>
        <BoneRows count={6} />
      </Skeleton>
    );
  } else if (feed.status === 'error') {
    emptyState = (
      <View style={styles.errorState}>
        <Text style={styles.empty}>{feed.error ?? t('history.loadFailed')}</Text>
        <PrimaryButton label={t('common.tryAgain')} onPress={feed.retry} />
      </View>
    );
  } else {
    emptyState = <Text style={styles.empty}>{t(filter.emptyKey)}</Text>;
  }

  const footer = feed.isLoadingMore ? (
    <SkeletonListFooter label={t('history.loadingMore')} />
  ) : feed.loadMoreError ? (
    <Pressable accessibilityRole="button" onPress={feed.loadMore} style={styles.footer}>
      <Text style={styles.footerError}>{t('history.loadMoreFailed')}</Text>
    </Pressable>
  ) : undefined;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <SectionList
        contentContainerStyle={styles.content}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={emptyState}
        ListFooterComponent={footer}
        ListHeaderComponent={header}
        onEndReached={feed.loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={feed.refresh} refreshing={feed.isRefreshing} tintColor={palette.accent} />
        }
        renderItem={({ item, index }) => (
          // Keyed by filter too, so switching chips replays the gentle stagger.
          <FadeIn delay={Math.min(index, 8) * motion.stagger} distance={10} key={`${filter.value}-${item.id}`}>
            <HistoryRow row={toRow(item)} s={s} styles={styles} />
          </FadeIn>
        )}
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={styles.dayHeader}>
            {section.title}
          </Text>
        )}
        sections={feed.status === 'ready' ? sections : []}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
      />
    </SafeAreaView>
  );
}

function HistoryRow({ row, s, styles }: { row: HistoryRowData; s: Scale; styles: ReturnType<typeof createStyles> }) {
  const label = [row.title, row.kind, row.detail, formatPaise(row.amount)].filter(Boolean).join('. ');
  // Entries take their own colour (You gave orange, You got green); the rest the brand green.
  const iconColor = row.soft ? row.color : palette.accent;
  let icon: ReactNode;
  if (row.icon === 'interest') icon = <Text style={[styles.rowIconText, { color: iconColor }]}>%</Text>;
  else if (row.icon === 'bank') icon = <BankIcon color={iconColor} size={s(18)} strokeWidth={2.2} />;
  else if (row.icon === 'wallet') icon = <WalletIcon color={iconColor} size={s(18)} strokeWidth={2.2} />;
  else {
    const Arrow = row.icon === 'out' ? ArrowUpRightIcon : ArrowDownLeftIcon;
    icon = <Arrow color={iconColor} size={s(18)} strokeWidth={2.4} />;
  }
  const content = (
    <>
      <View style={[styles.rowIcon, row.soft ? { backgroundColor: row.soft } : null]}>{icon}</View>
      <View style={styles.rowCopy}>
        <Text numberOfLines={1} style={styles.rowTitle}>
          {row.title}
        </Text>
        {/* What happened is never cut short (it may wrap); only a long note is. */}
        {row.kind || row.detail ? (
          <View style={styles.rowLine}>
            {row.kind ? <Text style={[styles.rowKind, { color: row.color }]}>{row.kind}</Text> : null}
            {row.detail ? (
              <Text numberOfLines={2} style={styles.rowDetail}>
                {row.kind ? `· ${row.detail}` : row.detail}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      <Text style={[styles.rowAmount, { color: row.color }]}>{formatPaise(row.amount)}</Text>
    </>
  );
  if (row.onPress) {
    return (
      <ScalePressable
        accessibilityLabel={label}
        accessibilityRole="button"
        onPress={row.onPress}
        scaleTo={0.98}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        {content}
      </ScalePressable>
    );
  }
  return (
    <View accessibilityLabel={label} accessible style={styles.row}>
      {content}
    </View>
  );
}

function joinDetail(...parts: (string | null | undefined)[]): string {
  return parts.filter((part) => part && part.trim()).join(' · ');
}

// ---- Shop ------------------------------------------------------------------

const SHOP_FILTERS: { value: ShopHistoryFilter; labelKey: string; emptyKey: string }[] = [
  { emptyKey: 'history.empty', labelKey: 'history.filter.all', value: 'all' },
  { emptyKey: 'history.emptyFor.gave', labelKey: 'history.filter.gave', value: 'gave' },
  { emptyKey: 'history.emptyFor.got', labelKey: 'history.filter.got', value: 'got' },
  { emptyKey: 'history.emptyFor.interest', labelKey: 'history.filter.interest', value: 'interest' },
  { emptyKey: 'history.emptyFor.payouts', labelKey: 'history.filter.payouts', value: 'payouts' },
];

async function fetchShopPage(filter: ShopHistoryFilter, cursor: string | null): Promise<HistoryPage<ShopHistoryItem>> {
  const page = await fetchShopHistory({ cursor, filter });
  return { items: page.items, nextCursor: page.nextCursor, totals: { in: page.totals.got, out: page.totals.gave } };
}

/** A payout's colour: green once paid, neutral while on the way, muted if it failed. */
function payoutColor(status: 'pending' | 'paid' | 'failed'): string {
  if (status === 'paid') return palette.teal;
  return status === 'failed' ? palette.muted : palette.text;
}

export function shopHistoryRow(item: ShopHistoryItem): HistoryRowData {
  switch (item.source) {
    case 'entry':
      return {
        amount: item.amount,
        color: entryColors[item.type].main,
        detail: joinDetail(formatIstTime(item.at), item.note),
        icon: item.type === 'interest' ? 'interest' : raisesBalance(item.type) ? 'out' : 'in',
        kind: shopEntryTitle(item.type),
        soft: entryColors[item.type].soft,
        title: item.customerName,
      };
    case 'withdrawal':
      return {
        amount: item.amount,
        color: payoutColor(item.status),
        detail: joinDetail(translate('history.youGet', { amount: formatPaise(item.netAmount) }), formatIstTime(item.at)),
        icon: 'bank',
        kind: translate(`withdraw.status.${item.status}`),
        title: translate('history.withdrawalTo', { bank: item.bankName, last4: item.accountNumberLast4 }),
      };
    case 'cash_out':
      return {
        amount: item.amount,
        color: payoutColor(item.status),
        detail: joinDetail(translate('history.youGet', { amount: formatPaise(item.netAmount) }), formatIstTime(item.at)),
        icon: 'wallet',
        kind: translate(`withdraw.status.${item.status}`),
        title: `${translate('history.cashOut')} · ${item.customerName}`,
      };
  }
}

type ShopProps = MainTabScreenProps<'History'>;

/** Bumps a counter whenever the tab regains focus (not its first focus). */
function useFocusCount(navigation: { addListener: (event: 'focus', listener: () => void) => () => void }): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let firstFocus = true;
    return navigation.addListener('focus', () => {
      if (firstFocus) {
        firstFocus = false;
        return;
      }
      setCount((value) => value + 1);
    });
  }, [navigation]);
  return count;
}

/** The shop's History tab: entries across all customers, withdrawals and cash-outs. */
export function HistoryScreen({ navigation }: ShopProps) {
  const { t } = useTranslation();
  const focusCount = useFocusCount(navigation);
  // An entry or customer was saved somewhere: reload.
  const [changeCount, setChangeCount] = useState(0);
  useEffect(() => onCustomersChanged(() => setChangeCount((value) => value + 1)), []);

  const toRow = (item: ShopHistoryItem): HistoryRowData => {
    const row = shopHistoryRow(item);
    // Any record with a transaction ID opens its details (which can open the khata).
    const { ref } = item;
    if (ref) return { ...row, onPress: () => navigation.navigate('TransactionDetails', { ref }) };
    if (item.source !== 'entry') return row;
    const { customerId } = item;
    return {
      ...row,
      onPress: () => navigation.navigate('Customers', { initial: false, params: { customerId }, screen: 'Ledger' }),
    };
  };

  return (
    <HistoryView
      fetchPage={fetchShopPage}
      filters={SHOP_FILTERS}
      reloadKey={`${focusCount}-${changeCount}`}
      toRow={toRow}
      totalLabels={[t('entry.youGave'), t('entry.youGot')]}
    />
  );
}

// ---- Customer ----------------------------------------------------------------

const CUSTOMER_FILTERS: { value: CustomerHistoryFilter; labelKey: string; emptyKey: string }[] = [
  { emptyKey: 'history.empty', labelKey: 'history.filter.all', value: 'all' },
  { emptyKey: 'history.emptyFor.took', labelKey: 'history.filter.took', value: 'took' },
  { emptyKey: 'history.emptyFor.paid', labelKey: 'history.filter.paid', value: 'paid' },
  { emptyKey: 'history.emptyFor.interest', labelKey: 'history.filter.interest', value: 'interest' },
];

async function fetchCustomerPage(
  filter: CustomerHistoryFilter,
  cursor: string | null,
): Promise<HistoryPage<CustomerHistoryItem>> {
  const page = await fetchCustomerHistory({ cursor, filter });
  return { items: page.items, nextCursor: page.nextCursor, totals: { in: page.totals.paid, out: page.totals.took } };
}

export function customerHistoryRow(item: CustomerHistoryItem): HistoryRowData {
  if (item.source === 'payment') {
    return {
      amount: item.amount,
      color: palette.teal,
      detail: paymentSplitLine(item) ?? formatIstTime(item.at),
      icon: 'in',
      title: translate('customerKhata.paidOnline'),
    };
  }
  // Taking udhaar, interest, and Kaapy paying the shop for them all raise what they owe.
  const owed = item.type === 'gave' || item.type === 'interest' || item.type === 'kaapy_paid';
  const note =
    item.note ||
    (item.type === 'kaapy_paid'
      ? translate('customerKhata.kaapyPaidNote')
      : item.type === 'to_wallet'
        ? translate('customerKhata.toWalletNote')
        : null);
  return {
    amount: item.amount,
    color: owed ? palette.due : palette.teal,
    detail: joinDetail(formatIstTime(item.at), note),
    icon: item.type === 'interest' ? 'interest' : owed ? 'out' : 'in',
    kind: customerEntryTitle(item.type),
    soft: owed ? palette.dueSoft : palette.tealSoft,
    title: item.shopName,
  };
}

type CustomerProps = CompositeScreenProps<
  BottomTabScreenProps<CustomerTabParamList, 'History'>,
  NativeStackScreenProps<RootStackParamList>
>;

/** The customer's History tab: entries at every shop and their online payments. */
export function CustomerHistoryScreen({ navigation }: CustomerProps) {
  const { t } = useTranslation();
  const { dataVersion } = useCustomerSession();
  const focusCount = useFocusCount(navigation);
  // History entries name the shop, not the khata: look the khata up once, on the first tap.
  const khataIds = useRef(new Map<string, string>());

  async function openKhata(shopId: string) {
    if (!khataIds.current.has(shopId)) {
      try {
        const list = await fetchKhatas();
        for (const khata of list.items) khataIds.current.set(khata.shopId, khata.id);
      } catch {
        // Falls back to the shop's page, which links to the khata.
      }
    }
    const khataId = khataIds.current.get(shopId);
    if (khataId) navigation.navigate('CustomerKhata', { khataId });
    else navigation.navigate('CustomerShop', { shopId });
  }

  const toRow = (item: CustomerHistoryItem): HistoryRowData => {
    const row = customerHistoryRow(item);
    const { ref } = item;
    if (ref) return { ...row, onPress: () => navigation.navigate('TransactionDetails', { ref }) };
    if (item.source !== 'entry') return row;
    const { shopId } = item;
    return { ...row, onPress: () => openKhata(shopId) };
  };

  return (
    <HistoryView
      fetchPage={fetchCustomerPage}
      filters={CUSTOMER_FILTERS}
      reloadKey={`${focusCount}-${dataVersion}`}
      toRow={toRow}
      totalLabels={[t('customerKhata.youTook'), t('customerKhata.youPaid')]}
    />
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(24), paddingHorizontal: s(20) },
    totalsCaption: { color: palette.muted, ...fonts.bold, fontSize: s.font(13), marginBottom: s(6) },
    totals: { flexDirection: 'row', gap: s(10), marginBottom: s(12) },
    totalCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      flex: 1,
      padding: s(14),
    },
    totalLabel: { color: palette.muted, ...fonts.regular, fontSize: s.font(13) },
    totalAmount: { ...fonts.bold, fontSize: s.font(20), marginTop: s(2) },
    dayHeader: { color: palette.muted, ...fonts.bold, fontSize: s.font(13), paddingBottom: s(2), paddingTop: s(14) },
    empty: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), paddingTop: s(24), textAlign: 'center' },
    errorState: { gap: s(12), paddingTop: s(16) },
    dayHeaderSkeleton: { paddingBottom: s(4), paddingTop: s(16) },
    footer: { alignItems: 'center', paddingVertical: s(16) },
    footerError: { color: palette.danger, ...fonts.semiBold, fontSize: s.font(13), textAlign: 'center' },
    row: {
      alignItems: 'center',
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      paddingVertical: s(12),
    },
    pressed: { opacity: 0.75 },
    rowIcon: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(20),
      height: s(40),
      justifyContent: 'center',
      width: s(40),
    },
    rowIconText: { color: palette.accent, ...fonts.bold, fontSize: s.font(17) },
    rowCopy: { flex: 1, gap: s(2) },
    rowTitle: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15) },
    rowLine: { alignItems: 'baseline', columnGap: s(4), flexDirection: 'row', flexWrap: 'wrap' },
    rowKind: { ...fonts.semiBold, fontSize: s.font(13) },
    rowDetail: { color: palette.muted, flexShrink: 1, ...fonts.regular, fontSize: s.font(13) },
    rowAmount: { ...fonts.bold, fontSize: s.font(15) },
  });
}
