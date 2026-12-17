import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../../api/errors';
import { AmountCard } from '../../components/AmountCard';
import { BackButton } from '../../components/BackButton';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from '../../components/icons';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SectionLabel } from '../../components/SectionLabel';
import { Bone, BoneRows, Skeleton, SkeletonListFooter } from '../../components/Skeleton';
import { fetchKhataEntries, type Khata, type KhataEntry } from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import type { RootStackParamList } from '../../navigation';
import { entryColors, fonts, palette, raisesBalance } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { formatIstTime, istDayKey, istDayLabel } from '../../utils/datetime';
import { formatPaise } from '../../utils/money';
import { customerEntryTitle } from '../../utils/entryText';
import { PopOnChange } from '../../animations/PopOnChange';
import { FadeIn, motion, ScalePressable } from '../../animations/motion';
import { t } from '../../i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerKhata'>;

type DaySection = { key: string; title: string; data: KhataEntry[] };

function groupByDay(entries: KhataEntry[]): DaySection[] {
  const sections: DaySection[] = [];
  for (const entry of entries) {
    const key = istDayKey(entry.createdAt);
    const last = sections[sections.length - 1];
    if (last?.key === key) last.data.push(entry);
    else sections.push({ data: [entry], key, title: istDayLabel(key) });
  }
  return sections;
}

function headline(khata: Khata): string {
  if (khata.balance > 0) return t('customerKhata.youOwe', { shop: khata.shopName });
  if (khata.balance < 0) return t('customerKhata.advance', { shop: khata.shopName });
  return t('customerKhata.settled', { shop: khata.shopName });
}

function balanceLabel(balance: number): string {
  return balance < 0
    ? t('ledger.advanceAfter', { amount: formatPaise(balance) })
    : t('ledger.balanceAfter', { amount: formatPaise(balance) });
}

/**
 * One shop's khata as the customer sees it: read-only. From the customer's
 * side, the shop's "You gave" is "You took" and "You got" is "You paid".
 * When they owe something, a Pay bar at the bottom opens Pay (which pays Kaapy:
 * it clears what they owe, oldest first, so it is not tied to this shop).
 */
export function CustomerKhataScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  useTranslation();
  const { khataId } = route.params;
  const { dataVersion } = useCustomerSession();
  const [khata, setKhata] = useState<Khata | null>(null);
  const [entries, setEntries] = useState<KhataEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);
  const loadingMore = useRef(false);
  const sections = useMemo(() => groupByDay(entries), [entries]);

  const load = useCallback(async () => {
    try {
      const page = await fetchKhataEntries(khataId);
      setKhata(page.khata);
      setEntries(page.items);
      setNextCursor(page.nextCursor);
      setError(null);
    } catch (loadError) {
      setError(friendlyErrorMessage(loadError, 'customerKhata.loadFailed'));
    }
  }, [khataId]);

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
    setIsLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const page = await fetchKhataEntries(khataId, nextCursor);
      setEntries((current) => [...current, ...page.items.filter((item) => !current.some((old) => old.id === item.id))]);
      setNextCursor(page.nextCursor);
    } catch {
      setLoadMoreFailed(true);
    } finally {
      loadingMore.current = false;
      setIsLoadingMore(false);
    }
  }

  if (!khata) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <View style={styles.backRow}>
            <BackButton onPress={navigation.goBack} />
          </View>
          {error ? (
            <View style={styles.errorState}>
              <Text style={styles.empty}>{error}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={load} />
            </View>
          ) : (
            <Skeleton label={t('common.loading')} style={styles.skeleton}>
              {/* Shop name and place, the big centred balance, then entries. */}
              <View style={styles.skeletonTitle}>
                <Bone height={20} width="55%" />
                <Bone height={10} width="40%" />
              </View>
              <View style={styles.skeletonBalance}>
                <Bone width="45%" />
                <Bone height={40} width="50%" />
                <Bone height={18} round={9} width="25%" />
              </View>
              <Bone height={11} width="20%" />
              <BoneRows count={5} />
            </Skeleton>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const header = (
    <View>
      <ScreenHeader onBack={navigation.goBack} title={khata.shopName} />
      <Text numberOfLines={2} style={styles.subtitle}>
        {[khata.shopCity, t('customerKhata.savedAs', { name: khata.nameAtShop })].filter(Boolean).join(' · ')}
      </Text>
      <FadeIn delay={motion.stagger} from="scale" style={styles.big}>
        <PopOnChange value={khata.balance}>
          <AmountCard
            align="center"
            amount={formatPaise(khata.balance)}
            label={headline(khata)}
            tone={khata.balance > 0 ? 'due' : 'good'}
          />
        </PopOnChange>
      </FadeIn>
      {error ? <Text style={styles.inlineError}>{error}</Text> : null}
      <SectionLabel>{t('ledger.entries')}</SectionLabel>
    </View>
  );

  const footer = (
    <View>
      {isLoadingMore ? (
        <SkeletonListFooter label={t('ledger.loadingOlder')} />
      ) : loadMoreFailed ? (
        <Pressable accessibilityRole="button" onPress={loadMore} style={styles.footer}>
          <Text style={styles.footerError}>{t('ledger.loadOlderFailed')}</Text>
        </Pressable>
      ) : null}
      {entries.length > 0 ? <Text style={styles.readOnly}>{t('customerKhata.readOnly')}</Text> : null}
    </View>
  );
  const owes = khata.balance > 0;

  return (
    <SafeAreaView edges={owes ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']} style={styles.safeArea}>
      <SectionList
        contentContainerStyle={styles.content}
        keyExtractor={(entry) => entry.id}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>{t('customerKhata.empty')}</Text>
            <Text style={styles.empty}>{t('customerKhata.emptyNext')}</Text>
          </View>
        }
        ListFooterComponent={footer}
        ListHeaderComponent={header}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={refresh} refreshing={isRefreshing} tintColor={palette.accent} />
        }
        renderItem={({ item, index }) => {
          const { ref } = item;
          return (
            <FadeIn delay={Math.min(index, 8) * motion.stagger} distance={10}>
              <EntryRow
                entry={item}
                onOpen={ref ? () => navigation.navigate('TransactionDetails', { fromKhata: true, ref }) : undefined}
                s={s}
                styles={styles}
              />
            </FadeIn>
          );
        }}
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={styles.dayHeader}>
            {section.title}
          </Text>
        )}
        sections={sections}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
      />
      {owes ? (
        <View style={styles.payBar}>
          <PrimaryButton label={t('customerKhatas.pay')} onPress={() => navigation.navigate('CustomerPay')} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function EntryRow({
  entry,
  onOpen,
  s,
  styles,
}: {
  entry: KhataEntry;
  /** Opens the entry's details (entries with a transaction ID). */
  onOpen?: () => void;
  s: Scale;
  styles: ReturnType<typeof createStyles>;
}) {
  // Same as the shop's ledger: an up arrow for what raises the balance; owed amounts in the due colour.
  const colors = entryColors[entry.type];
  const Arrow = raisesBalance(entry.type) ? ArrowUpRightIcon : ArrowDownLeftIcon;
  const title = customerEntryTitle(entry.type);
  const note =
    entry.type === 'kaapy_paid'
      ? t('customerKhata.kaapyPaidNote')
      : entry.type === 'to_wallet'
        ? t('customerKhata.toWalletNote')
        : entry.note;
  const time = formatIstTime(entry.createdAt);
  const after = balanceLabel(entry.balanceAfter);

  const label = [t('ledger.entryA11y', { amount: formatPaise(entry.amount), time, title }), note, after]
    .filter(Boolean)
    .join('. ');
  const content = (
    <>
      <View style={styles.entryIcon}>
        <Arrow color={palette.accent} size={s(18)} strokeWidth={2.4} />
      </View>
      <View style={styles.entryCopy}>
        <Text style={styles.entryTitle}>{title}</Text>
        <Text numberOfLines={2} style={styles.entryMeta}>
          {note ? `${time} · ${note}` : time}
        </Text>
      </View>
      <View style={styles.entryAmountColumn}>
        <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.entryAmount, { color: colors.main }]}>
          {formatPaise(entry.amount)}
        </Text>
        <Text style={styles.entryBalance}>{after}</Text>
      </View>
    </>
  );
  if (onOpen) {
    return (
      <ScalePressable
        accessibilityLabel={label}
        accessibilityRole="button"
        onPress={onOpen}
        scaleTo={0.98}
        style={({ pressed }) => [styles.entryRow, pressed && styles.entryPressed]}
      >
        {content}
      </ScalePressable>
    );
  }
  return (
    <View accessible accessibilityLabel={label} style={styles.entryRow}>
      {content}
    </View>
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
    backRow: {
      paddingBottom: s(12),
      paddingTop: s(8),
    },
    subtitle: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
      marginTop: -s(6),
      paddingLeft: s(44),
    },
    big: {
      paddingBottom: s(2),
      paddingTop: s(6),
    },
    // A plain note under the entries.
    readOnly: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
      lineHeight: s.line(19),
      paddingTop: s(16),
      textAlign: 'center',
    },
    payBar: {
      backgroundColor: palette.background,
      borderTopColor: palette.border,
      borderTopWidth: 1,
      paddingBottom: s(12),
      paddingHorizontal: s(20),
      paddingTop: s(12),
    },
    dayHeader: {
      color: palette.muted,
      ...fonts.bold,
      fontSize: s.font(13),
      paddingBottom: s(2),
      paddingTop: s(14),
    },
    entryPressed: {
      opacity: 0.75,
    },
    entryRow: {
      alignItems: 'center',
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      paddingVertical: s(12),
    },
    entryIcon: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(20),
      height: s(40),
      justifyContent: 'center',
      width: s(40),
    },
    entryCopy: {
      flex: 1,
      gap: s(2),
    },
    entryTitle: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
    },
    entryMeta: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    entryAmountColumn: {
      alignItems: 'flex-end',
      gap: s(2),
    },
    entryAmount: {
      ...fonts.bold,
      fontSize: s.font(15),
    },
    entryBalance: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      textAlign: 'center',
    },
    emptyState: {
      gap: s(6),
      paddingVertical: s(24),
    },
    emptyTitle: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
      textAlign: 'center',
    },
    inlineError: {
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      marginBottom: s(12),
    },
    skeleton: {
      gap: s(14),
    },
    skeletonTitle: {
      gap: s(8),
    },
    skeletonBalance: {
      alignItems: 'center',
      gap: s(8),
      paddingVertical: s(6),
    },
    errorState: {
      gap: s(12),
      paddingTop: s(16),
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
