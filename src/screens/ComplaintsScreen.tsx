import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { FadeIn, motion, ScalePressable } from '../animations/motion';
import {
  fetchShopComplaints,
  isComplaintOpen,
  onComplaintsChanged,
  type Complaint,
  type ComplaintPage,
  type ShopComplaintBox,
} from '../api/complaints';
import { friendlyErrorMessage } from '../api/errors';
import { Chips } from '../components/Chips';
import { ComplaintRow } from '../components/ComplaintParts';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenHeader } from '../components/ScreenHeader';
import { Bone, Skeleton, SkeletonListFooter } from '../components/Skeleton';
import { fetchCustomerComplaints } from '../customer/api';
import { useCustomerSession } from '../customer/CustomerSession';
import type { RootStackParamList } from '../navigation';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import type { TransactionViewer } from '../utils/entryText';

/**
 * Complaint lists, newest first, a page at a time. The customer's (from
 * Account): All, Open or Closed. The shop's (from Profile and Home): what
 * customers sent it, and what it sent to Kaapy.
 */

const SKELETON_ROWS = 5;
/** Keeps loading pages until a filter shows at least this many (the filter is applied here). */
const MIN_FILTERED = 8;

type FeedState = {
  items: Complaint[];
  nextCursor: string | null;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  isRefreshing: boolean;
  isLoadingMore: boolean;
  loadMoreError: string | null;
};

const EMPTY_FEED: FeedState = {
  error: null,
  isLoadingMore: false,
  isRefreshing: false,
  items: [],
  loadMoreError: null,
  nextCursor: null,
  status: 'loading',
};

/** The first page (again when fetchPage changes), further pages with nextCursor. */
function useComplaintFeed(fetchPage: (cursor: string | null) => Promise<ComplaintPage>) {
  const [state, setState] = useState<FeedState>(EMPTY_FEED);
  // Ignores answers from an older load (another tab, or a refresh that raced a newer one).
  const generation = useRef(0);
  const loadingMore = useRef(false);

  const load = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent') => {
      const current = ++generation.current;
      loadingMore.current = false;
      if (mode === 'initial') setState(EMPTY_FEED);
      if (mode === 'refresh') setState((previous) => ({ ...previous, isRefreshing: true }));
      try {
        const page = await fetchPage(null);
        if (current !== generation.current) return;
        setState({ ...EMPTY_FEED, items: page.items, nextCursor: page.nextCursor, status: 'ready' });
      } catch (error) {
        if (current !== generation.current) return;
        const message = friendlyErrorMessage(error, 'complaint.listFailed');
        setState((previous) => ({
          ...previous,
          error: message,
          isRefreshing: false,
          // A failed refresh keeps what is already on screen.
          status: previous.status === 'ready' ? 'ready' : 'error',
        }));
      }
    },
    [fetchPage],
  );

  useEffect(() => {
    load('initial');
  }, [load]);

  const loadMore = useCallback(async () => {
    if (state.status !== 'ready' || !state.nextCursor || loadingMore.current || state.isRefreshing) return;
    loadingMore.current = true;
    const current = generation.current;
    const cursor = state.nextCursor;
    setState((previous) => ({ ...previous, isLoadingMore: true, loadMoreError: null }));
    try {
      const page = await fetchPage(cursor);
      if (current !== generation.current) return;
      setState((previous) => {
        const seen = new Set(previous.items.map((item) => item.ref));
        return {
          ...previous,
          isLoadingMore: false,
          items: [...previous.items, ...page.items.filter((item) => !seen.has(item.ref))],
          nextCursor: page.nextCursor,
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
  }, [fetchPage, state.isRefreshing, state.nextCursor, state.status]);

  return {
    ...state,
    loadMore,
    refresh: () => load('refresh'),
    reload: useCallback(() => load('silent'), [load]),
    retry: () => load('initial'),
  };
}

type ListProps = {
  title: string;
  onBack: () => void;
  viewer: TransactionViewer;
  feed: ReturnType<typeof useComplaintFeed>;
  /** What to show (filters applied here); defaults to every item loaded. */
  items?: Complaint[];
  /** Chips or tabs under the title. */
  controls: ReactNode;
  emptyText: string;
  emptyHint?: string;
  /** Changes when the shown set changes, to replay the row animation. */
  listKey: string;
  onOpen: (ref: string) => void;
};

function ComplaintList({ title, onBack, viewer, feed, items, controls, emptyText, emptyHint, listKey, onOpen }: ListProps) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const shown = items ?? feed.items;

  let empty: ReactNode;
  if (feed.status === 'loading') {
    empty = (
      <Skeleton label={t('common.loading')}>
        {/* Complaint rows: who, the record, reason and date, a status pill. */}
        {Array.from({ length: SKELETON_ROWS }).map((_, index) => (
          <View key={index} style={[styles.skeletonRow, index < SKELETON_ROWS - 1 && styles.divider]}>
            <Bone height={15} width="55%" />
            <Bone width="45%" />
            <Bone height={10} width="65%" />
            <Bone height={20} round={10} width={s(70)} />
          </View>
        ))}
      </Skeleton>
    );
  } else if (feed.status === 'error') {
    empty = (
      <View style={styles.errorState}>
        <Text style={styles.empty}>{feed.error ?? t('complaint.listFailed')}</Text>
        <PrimaryButton label={t('common.tryAgain')} onPress={feed.retry} />
      </View>
    );
  } else if (feed.nextCursor) {
    // The filter hides everything loaded so far: more pages are on their way.
    empty = <SkeletonListFooter avatar={false} label={t('history.loadingMore')} />;
  } else {
    empty = (
      <View style={styles.emptyState}>
        <Text style={styles.emptyTitle}>{emptyText}</Text>
        {emptyHint ? <Text style={styles.empty}>{emptyHint}</Text> : null}
      </View>
    );
  }

  const footer =
    feed.isLoadingMore && shown.length > 0 ? (
      <SkeletonListFooter avatar={false} label={t('history.loadingMore')} />
    ) : feed.loadMoreError ? (
      <Pressable accessibilityRole="button" onPress={feed.loadMore} style={styles.footer}>
        <Text style={styles.footerError}>{t('history.loadMoreFailed')}</Text>
      </Pressable>
    ) : undefined;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <FlatList
        contentContainerStyle={styles.content}
        data={feed.status === 'ready' ? shown : []}
        keyExtractor={(item) => item.ref}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        ListHeaderComponent={
          <View>
            <ScreenHeader onBack={onBack} title={title} />
            {controls}
          </View>
        }
        onEndReached={feed.loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={feed.refresh} refreshing={feed.isRefreshing} tintColor={palette.accent} />
        }
        renderItem={({ item, index }) => (
          <FadeIn delay={Math.min(index, 8) * motion.stagger} distance={10} key={`${listKey}-${item.ref}`}>
            <ComplaintRow complaint={item} isLast={index === shown.length - 1} onPress={() => onOpen(item.ref)} viewer={viewer} />
          </FadeIn>
        )}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

type CustomerFilter = 'all' | 'open' | 'closed';
const CUSTOMER_FILTERS: { value: CustomerFilter; labelKey: string; emptyKey: string }[] = [
  { emptyKey: 'complaint.empty', labelKey: 'complaint.filterAll', value: 'all' },
  { emptyKey: 'complaint.emptyOpen', labelKey: 'complaint.filterOpen', value: 'open' },
  { emptyKey: 'complaint.emptyClosed', labelKey: 'complaint.filterClosed', value: 'closed' },
];

/**
 * The customer's complaints. Open covers "open" and "being checked", Closed
 * "solved" and "rejected"; the server filters by one status only, so the
 * filter is applied here (and more pages load while it shows too few).
 */
export function CustomerComplaintsScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'CustomerComplaints'>) {
  const { t } = useTranslation();
  const { dataVersion } = useCustomerSession();
  const [filterIndex, setFilterIndex] = useState(0);
  const filter = CUSTOMER_FILTERS[filterIndex];
  const fetchPage = useCallback((cursor: string | null) => fetchCustomerComplaints({ cursor }), []);
  const feed = useComplaintFeed(fetchPage);
  const { reload, loadMore } = feed;

  const shown = useMemo(
    () =>
      filter.value === 'all'
        ? feed.items
        : feed.items.filter((item) => isComplaintOpen(item.status) === (filter.value === 'open')),
    [feed.items, filter.value],
  );

  // Back from a complaint (replied, sent on to Kaapy) or a push arrived: fetch again quietly.
  useEffect(() => navigation.addListener('focus', reload), [navigation, reload]);
  const firstVersion = useRef(dataVersion);
  useEffect(() => {
    if (firstVersion.current === dataVersion) return;
    firstVersion.current = dataVersion;
    reload();
  }, [dataVersion, reload]);

  useEffect(() => {
    if (feed.status === 'ready' && feed.nextCursor && !feed.isLoadingMore && !feed.loadMoreError && shown.length < MIN_FILTERED) {
      loadMore();
    }
  }, [feed.isLoadingMore, feed.loadMoreError, feed.nextCursor, feed.status, loadMore, shown.length]);

  return (
    <ComplaintList
      controls={<Chips labels={CUSTOMER_FILTERS.map((option) => t(option.labelKey))} onSelect={setFilterIndex} selected={filterIndex} />}
      emptyHint={filter.value === 'all' ? t('complaint.emptyHint') : undefined}
      emptyText={t(filter.emptyKey)}
      feed={feed}
      items={shown}
      listKey={filter.value}
      onBack={navigation.goBack}
      onOpen={(ref) => navigation.navigate('ComplaintDetails', { ref })}
      title={t('complaint.myComplaints')}
      viewer="customer"
    />
  );
}

const SHOP_BOXES: { value: ShopComplaintBox; labelKey: string; emptyKey: string }[] = [
  { emptyKey: 'complaint.emptyReceived', labelKey: 'complaint.fromCustomers', value: 'received' },
  { emptyKey: 'complaint.emptyMine', labelKey: 'complaint.sentToKaapyTab', value: 'mine' },
];

/** The shop's complaints: "From customers" (to answer, first) and "Sent to Kaapy". */
export function ShopComplaintsScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'ShopComplaints'>) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const [boxIndex, setBoxIndex] = useState(0);
  const box = SHOP_BOXES[boxIndex];
  const fetchPage = useCallback((cursor: string | null) => fetchShopComplaints({ box: box.value, cursor }), [box.value]);
  const feed = useComplaintFeed(fetchPage);
  const { reload } = feed;

  useEffect(() => navigation.addListener('focus', reload), [navigation, reload]);
  useEffect(() => onComplaintsChanged(reload), [reload]);

  const tabs = (
    <View accessibilityRole="tablist" style={styles.segments}>
      {SHOP_BOXES.map((option, index) => {
        const isOn = index === boxIndex;
        return (
          <ScalePressable
            accessibilityRole="button"
            accessibilityState={{ selected: isOn }}
            key={option.value}
            onPress={() => setBoxIndex(index)}
            scaleTo={0.97}
            style={({ pressed }) => [styles.segment, isOn && styles.segmentOn, pressed && styles.pressed]}
          >
            <Text style={[styles.segmentText, isOn && styles.segmentTextOn]}>{t(option.labelKey)}</Text>
          </ScalePressable>
        );
      })}
    </View>
  );

  return (
    <ComplaintList
      controls={tabs}
      emptyHint={box.value === 'mine' ? t('complaint.emptyHint') : undefined}
      emptyText={t(box.emptyKey)}
      feed={feed}
      listKey={box.value}
      onBack={navigation.goBack}
      onOpen={(ref) => navigation.navigate('ComplaintDetails', { ref })}
      title={t('complaint.listTitle')}
      viewer="shop"
    />
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(24), paddingHorizontal: s(20) },
    divider: { borderBottomColor: palette.border, borderBottomWidth: 1 },
    pressed: { opacity: 0.75 },
    skeletonRow: { gap: s(7), paddingVertical: s(14) },
    emptyState: { alignItems: 'center', gap: s(6), paddingHorizontal: s(12), paddingVertical: s(32) },
    emptyTitle: { color: palette.text, ...fonts.bold, fontSize: s.font(16), textAlign: 'center' },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      textAlign: 'center',
    },
    errorState: { gap: s(12), paddingTop: s(16) },
    footer: { alignItems: 'center', paddingVertical: s(16) },
    footerError: { color: palette.accent, ...fonts.semiBold, fontSize: s.font(14), textAlign: 'center' },
    segments: {
      backgroundColor: palette.track,
      borderRadius: radius.pill,
      flexDirection: 'row',
      gap: s(4),
      marginBottom: s(6),
      padding: s(4),
    },
    segment: {
      alignItems: 'center',
      borderRadius: radius.pill,
      flex: 1,
      justifyContent: 'center',
      minHeight: s(40),
      paddingHorizontal: s(10),
    },
    segmentOn: { backgroundColor: palette.surface },
    segmentText: { color: palette.muted, ...fonts.semiBold, fontSize: s.font(14), textAlign: 'center' },
    segmentTextOn: { color: palette.accent, ...fonts.bold },
  });
}
