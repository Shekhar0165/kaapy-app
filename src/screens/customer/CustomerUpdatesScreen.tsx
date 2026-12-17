import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../../api/errors';
import { FadeIn, motion, ScalePressable } from '../../animations/motion';
import { Chips } from '../../components/Chips';
import { ArrowDownLeftIcon, ArrowUpRightIcon, BellIcon, CheckIcon } from '../../components/icons';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Bone, BoneCircle, Skeleton } from '../../components/Skeleton';
import {
  fetchNotifications,
  markNotificationsRead,
  type CustomerNotification,
} from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import type { RootStackParamList } from '../../navigation';
import { fonts, palette, radius, raisesBalance } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { formatIstDateTime, formatIstTime, istDayKey, istDayLabel } from '../../utils/datetime';
import { formatPaise } from '../../utils/money';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerUpdates'>;

const SKELETON_CARDS = 4;

/**
 * Every entry a shop added, newest first: the same text as the push
 * notification, kept here even if the push was missed or swiped away.
 */
export function CustomerUpdatesScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { dataVersion, setUnreadCount, unreadCount } = useCustomerSession();
  const [items, setItems] = useState<CustomerNotification[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const loadingMore = useRef(false);

  const load = useCallback(async () => {
    try {
      const page = await fetchNotifications();
      setItems(page.items);
      setNextCursor(page.nextCursor);
      setUnreadCount(page.unreadCount);
      setError(null);
    } catch (loadError) {
      setError(friendlyErrorMessage(loadError, 'customerUpdates.loadFailed'));
    }
  }, [setUnreadCount]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  async function refresh() {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }

  async function loadMore() {
    if (!nextCursor || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const page = await fetchNotifications(nextCursor);
      setItems((current) => [...(current ?? []), ...page.items]);
      setNextCursor(page.nextCursor);
    } catch {
      // Pull to refresh to try again.
    } finally {
      loadingMore.current = false;
    }
  }

  async function markAllRead() {
    setItems((current) => current?.map((item) => ({ ...item, read: true })) ?? null);
    setUnreadCount(0);
    try {
      setUnreadCount((await markNotificationsRead()).unreadCount);
    } catch {
      load();
    }
  }

  function open(item: CustomerNotification) {
    if (!item.read) {
      setItems((current) => current?.map((old) => (old.id === item.id ? { ...old, read: true } : old)) ?? null);
      setUnreadCount(Math.max(0, unreadCount - 1));
      markNotificationsRead([item.id])
        .then((result) => setUnreadCount(result.unreadCount))
        .catch(() => undefined);
    }
    navigation.navigate('CustomerKhata', { khataId: item.khataId });
  }

  const [onlyUnread, setOnlyUnread] = useState(0);
  const shown = items ? (onlyUnread ? items.filter((item) => !item.read) : items) : [];
  const rows = groupByDay(shown);

  const header = (
    <View>
      <ScreenHeader
        onBack={navigation.goBack}
        right={
          unreadCount > 0 ? (
            <ScalePressable accessibilityRole="button" hitSlop={6} onPress={markAllRead} style={styles.markAll}>
              <CheckIcon color={palette.accent} size={s(14)} strokeWidth={2.6} />
              <Text style={styles.markAllText}>{t('customerUpdates.markAllRead')}</Text>
            </ScalePressable>
          ) : null
        }
        title={t('customerUpdates.title')}
      />
      <FadeIn from="scale">
        <SummaryCard s={s} styles={styles} unreadCount={unreadCount} />
      </FadeIn>
      {items && items.length > 0 ? (
        <FadeIn delay={motion.stagger}>
          <Chips
            labels={[t('customerUpdates.filterAll'), t('customerUpdates.filterUnread')]}
            onSelect={setOnlyUnread}
            selected={onlyUnread}
          />
        </FadeIn>
      ) : null}
    </View>
  );

  if (!items) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View style={styles.content}>
          {header}
          {error ? (
            <View style={styles.errorState}>
              <Text style={styles.emptyBody}>{error}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={load} />
            </View>
          ) : (
            <Skeleton label={t('common.loading')}>
              {/* The All / Unread chips, a day header, then update cards. */}
              <View style={styles.skeletonChips}>
                <Bone height={32} round={16} width={s(56)} />
                <Bone height={32} round={16} width={s(76)} />
              </View>
              <Bone height={11} style={styles.skeletonDay} width="20%" />
              {Array.from({ length: SKELETON_CARDS }).map((_, index) => (
                <View key={index} style={styles.card}>
                  <BoneCircle />
                  <View style={styles.copy}>
                    <View style={styles.titleRow}>
                      <View style={styles.skeletonGrow}>
                        <Bone height={14} width="55%" />
                      </View>
                      <Bone height={10} width={s(40)} />
                    </View>
                    <Bone height={13} />
                    <Bone height={13} width="65%" />
                    <View style={styles.metaRow}>
                      <Bone height={24} round={12} width={s(72)} />
                      <Bone height={10} width="35%" />
                    </View>
                  </View>
                </View>
              ))}
            </Skeleton>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <FlatList
        contentContainerStyle={styles.content}
        data={rows}
        keyExtractor={(row) => row.key}
        ListEmptyComponent={
          <EmptyState
            body={onlyUnread && items.length > 0 ? t('customerUpdates.noUnread') : t('customerUpdates.empty')}
            s={s}
            styles={styles}
            title={onlyUnread && items.length > 0 ? t('customerUpdates.caughtUp') : t('customerUpdates.emptyTitle')}
          />
        }
        ListHeaderComponent={header}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={refresh} refreshing={isRefreshing} tintColor={palette.accent} />
        }
        renderItem={({ item: row, index }) =>
          row.kind === 'day' ? (
            <FadeIn delay={Math.min(index, 8) * motion.stagger}>
              <Text accessibilityRole="header" style={styles.dayHeader}>
                {row.label}
              </Text>
            </FadeIn>
          ) : (
            <FadeIn delay={Math.min(index, 8) * motion.stagger}>
              <UpdateCard item={row.item} onPress={() => open(row.item)} s={s} styles={styles} />
            </FadeIn>
          )
        }
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

type Row = { kind: 'day'; key: string; label: string } | { kind: 'item'; key: string; item: CustomerNotification };

/** Day headers ("Today", "Yesterday", "12 Oct 2026") between the updates, newest first. */
function groupByDay(items: CustomerNotification[]): Row[] {
  const rows: Row[] = [];
  let lastDay = '';
  for (const item of items) {
    const day = istDayKey(item.createdAt);
    if (day !== lastDay) {
      rows.push({ key: `day-${day}`, kind: 'day', label: istDayLabel(day) });
      lastDay = day;
    }
    rows.push({ item, key: item.id, kind: 'item' });
  }
  return rows;
}

function SummaryCard({ unreadCount, s, styles }: { unreadCount: number; s: Scale; styles: ReturnType<typeof createStyles> }) {
  const { t } = useTranslation();
  const caughtUp = unreadCount === 0;
  return (
    <View accessible style={styles.hero}>
      <View style={styles.heroBell}>
        <BellIcon color={palette.onGold} size={s(24)} />
        {caughtUp ? null : <View style={styles.heroBellDot} />}
      </View>
      <View style={styles.heroCopy}>
        {caughtUp ? (
          <Text style={styles.heroTitle}>{t('customerUpdates.caughtUp')}</Text>
        ) : (
          <View style={styles.heroCountRow}>
            <Text style={styles.heroCount}>{unreadCount}</Text>
            <Text style={styles.heroCountLabel}>{t('customerUpdates.unreadLabel')}</Text>
          </View>
        )}
        <Text style={styles.heroNote}>{t('customerUpdates.newSince')}</Text>
      </View>
    </View>
  );
}

function EmptyState({ title, body, s, styles }: { title: string; body: string; s: Scale; styles: ReturnType<typeof createStyles> }) {
  return (
    <FadeIn from="scale" style={styles.emptyState}>
      <View style={styles.emptyRingOuter}>
        <View style={styles.emptyRingInner}>
          <BellIcon color={palette.accent} size={s(30)} />
        </View>
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </FadeIn>
  );
}

function UpdateCard({
  item,
  onPress,
  s,
  styles,
}: {
  item: CustomerNotification;
  onPress: () => void;
  s: Scale;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation();
  // The shop "gave" = the customer took udhaar (raises what is owed); "got", online and wallet payments = paid.
  const took = raisesBalance(item.type);
  const Arrow = took ? ArrowUpRightIcon : ArrowDownLeftIcon;
  const when = formatIstDateTime(item.createdAt);
  const after =
    item.balanceAfter > 0
      ? t('customerUpdates.dueAfter', { amount: formatPaise(item.balanceAfter) })
      : item.balanceAfter < 0
        ? t('customerUpdates.advanceAfter', { amount: formatPaise(item.balanceAfter) })
        : t('customerUpdates.settledAfter');

  return (
    <ScalePressable
      accessibilityLabel={[item.read ? null : t('customerUpdates.unread'), item.body, when].filter(Boolean).join('. ')}
      accessibilityRole="button"
      onPress={onPress}
      scaleTo={0.98}
      style={[styles.card, item.read ? null : styles.cardUnread]}
    >
      {item.read ? null : <View style={styles.unreadBar} />}
      <View style={[styles.icon, { backgroundColor: took ? palette.dueSoft : palette.accentSoft }]}>
        <Arrow color={took ? palette.due : palette.accent} size={s(18)} strokeWidth={2.4} />
      </View>
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text numberOfLines={1} style={[styles.rowTitle, item.read ? null : styles.rowTitleUnread]}>
            {item.shopName}
          </Text>
          <Text style={styles.time}>{formatIstTime(item.createdAt)}</Text>
        </View>
        <Text style={styles.body}>{item.body}</Text>
        <View style={styles.metaRow}>
          <View style={[styles.amountPill, { backgroundColor: took ? palette.dueSoft : palette.accentSoft }]}>
            <Text style={[styles.amountText, { color: took ? palette.due : palette.accent }]}>
              {`${took ? '+' : '−'} ${formatPaise(item.amount)}`}
            </Text>
          </View>
          <Text numberOfLines={1} style={styles.after}>
            {after}
          </Text>
        </View>
      </View>
      {item.read ? null : <View accessibilityElementsHidden style={styles.dot} />}
    </ScalePressable>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(24), paddingHorizontal: s(20) },
    markAll: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: radius.pill,
      flexDirection: 'row',
      gap: s(4),
      // 38 tall, plus a 6 hitSlop above and below: at least 44 to tap.
      minHeight: s(38),
      paddingHorizontal: s(12),
      paddingVertical: s(7),
    },
    markAllText: { color: palette.accent, ...fonts.bold, fontSize: s.font(13) },
    // Design board .hero: green, radius 20, padding 18.
    hero: {
      alignItems: 'center',
      backgroundColor: palette.accent,
      borderRadius: radius.hero,
      flexDirection: 'row',
      gap: s(14),
      marginBottom: s(14),
      padding: s(18),
    },
    heroBell: {
      alignItems: 'center',
      backgroundColor: palette.gold,
      borderRadius: s(26),
      height: s(52),
      justifyContent: 'center',
      width: s(52),
    },
    heroBellDot: {
      backgroundColor: palette.due,
      borderColor: palette.gold,
      borderRadius: s(6),
      borderWidth: 2,
      height: s(12),
      position: 'absolute',
      right: s(12),
      top: s(11),
      width: s(12),
    },
    heroCopy: { flex: 1, gap: s(4) },
    heroCountRow: { alignItems: 'baseline', flexDirection: 'row', gap: s(8) },
    heroCount: { color: palette.onAccent, ...fonts.extraBold, fontSize: s.font(34), lineHeight: s.line(40) },
    heroCountLabel: { color: palette.onAccent, ...fonts.semiBold, fontSize: s.font(15), opacity: 0.9 },
    heroTitle: { color: palette.onAccent, ...fonts.bold, fontSize: s.font(18) },
    heroNote: { color: palette.onAccent, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(17), opacity: 0.85 },
    dayHeader: { color: palette.muted, ...fonts.bold, fontSize: s.font(13), paddingBottom: s(8), paddingTop: s(14) },
    // Design board .card, with a gold edge while unread.
    card: {
      alignItems: 'flex-start',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      marginBottom: s(10),
      overflow: 'hidden',
      padding: s(14),
    },
    cardUnread: { backgroundColor: '#FFFDF6', borderColor: palette.goldSoft },
    unreadBar: { backgroundColor: palette.gold, bottom: 0, left: 0, position: 'absolute', top: 0, width: s(4) },
    icon: { alignItems: 'center', borderRadius: s(20), height: s(40), justifyContent: 'center', width: s(40) },
    copy: { flex: 1, gap: s(4) },
    titleRow: { alignItems: 'center', flexDirection: 'row', gap: s(8) },
    rowTitle: { color: palette.text, ...fonts.semiBold, flex: 1, fontSize: s.font(15) },
    rowTitleUnread: { ...fonts.bold },
    time: { color: palette.muted, ...fonts.medium, fontSize: s.font(13) },
    body: { color: palette.text, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(19) },
    metaRow: { alignItems: 'center', flexDirection: 'row', gap: s(8), marginTop: s(4) },
    amountPill: { borderRadius: radius.pill, paddingHorizontal: s(10), paddingVertical: s(4) },
    amountText: { ...fonts.bold, fontSize: s.font(13) },
    after: { color: palette.muted, ...fonts.regular, flex: 1, fontSize: s.font(13) },
    dot: { backgroundColor: palette.gold, borderRadius: s(5), height: s(10), marginTop: s(4), width: s(10) },
    emptyState: { alignItems: 'center', gap: s(8), paddingHorizontal: s(12), paddingTop: s(36) },
    emptyRingOuter: {
      alignItems: 'center',
      backgroundColor: palette.goldSoft,
      borderRadius: s(48),
      height: s(96),
      justifyContent: 'center',
      marginBottom: s(8),
      width: s(96),
    },
    emptyRingInner: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(34),
      height: s(68),
      justifyContent: 'center',
      width: s(68),
    },
    emptyTitle: { color: palette.text, ...fonts.bold, fontSize: s.font(18), textAlign: 'center' },
    emptyBody: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(21), textAlign: 'center' },
    skeletonChips: { flexDirection: 'row', gap: s(8) },
    skeletonDay: { marginBottom: s(8), marginTop: s(14) },
    skeletonGrow: { flex: 1 },
    errorState: { gap: s(12), paddingTop: s(16) },
  });
}
