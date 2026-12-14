import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../../api/errors';
import { BackButton } from '../../components/BackButton';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from '../../components/icons';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SectionLabel } from '../../components/SectionLabel';
import { fetchKhataEntries, type Khata, type KhataEntry } from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import type { RootStackParamList } from '../../navigation';
import { entryColors, fonts, palette, radius, raisesBalance } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { formatIstTime, istDayKey, istDayLabel } from '../../utils/datetime';
import { formatPaise } from '../../utils/money';
import { customerEntryTitle } from '../../utils/entryText';
import { PopOnChange } from '../../animations/PopOnChange';
import { FadeIn, motion } from '../../animations/motion';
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
            <ActivityIndicator accessibilityLabel={t('common.loading')} color={palette.accent} style={styles.loading} />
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
      <FadeIn accessible delay={motion.stagger} from="scale" style={styles.big}>
        <Text style={styles.balanceLabel}>{headline(khata)}</Text>
        <PopOnChange value={khata.balance}>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[styles.balanceAmount, khata.balance <= 0 && styles.balanceSettled]}
          >
            {formatPaise(khata.balance)}
          </Text>
        </PopOnChange>
        <View style={styles.readOnlyPill}>
          <Text style={styles.readOnly}>{t('customerKhata.readOnly')}</Text>
        </View>
      </FadeIn>
      {error ? <Text style={styles.inlineError}>{error}</Text> : null}
      <SectionLabel>{t('ledger.entries')}</SectionLabel>
    </View>
  );

  const footer = isLoadingMore ? (
    <ActivityIndicator accessibilityLabel={t('ledger.loadingOlder')} color={palette.accent} style={styles.footer} />
  ) : loadMoreFailed ? (
    <Pressable accessibilityRole="button" onPress={loadMore} style={styles.footer}>
      <Text style={styles.footerError}>{t('ledger.loadOlderFailed')}</Text>
    </Pressable>
  ) : undefined;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <SectionList
        contentContainerStyle={styles.content}
        keyExtractor={(entry) => entry.id}
        ListEmptyComponent={<Text style={styles.empty}>{t('customerKhata.empty')}</Text>}
        ListFooterComponent={footer}
        ListHeaderComponent={header}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={refresh} refreshing={isRefreshing} tintColor={palette.accent} />
        }
        renderItem={({ item, index }) => (
          <FadeIn delay={Math.min(index, 8) * motion.stagger} distance={10}>
            <EntryRow entry={item} s={s} styles={styles} />
          </FadeIn>
        )}
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={styles.dayHeader}>
            {section.title}
          </Text>
        )}
        sections={sections}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
      />
    </SafeAreaView>
  );
}

function EntryRow({
  entry,
  s,
  styles,
}: {
  entry: KhataEntry;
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

  return (
    <View
      accessible
      accessibilityLabel={[t('ledger.entryA11y', { amount: formatPaise(entry.amount), time, title }), note, after]
        .filter(Boolean)
        .join('. ')}
      style={styles.entryRow}
    >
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
      fontSize: s.font(12),
      marginTop: -s(6),
      paddingLeft: s(44),
    },
    // The board's big centred amount.
    big: {
      alignItems: 'center',
      paddingBottom: s(14),
      paddingTop: s(6),
    },
    balanceLabel: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      textAlign: 'center',
    },
    balanceAmount: {
      color: palette.due,
      ...fonts.extraBold,
      fontSize: s.font(40),
    },
    balanceSettled: {
      color: palette.teal,
    },
    readOnlyPill: {
      backgroundColor: palette.accentSoft,
      borderRadius: radius.pill,
      marginTop: s(6),
      paddingHorizontal: s(10),
      paddingVertical: s(3),
    },
    readOnly: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(11),
      textAlign: 'center',
    },
    dayHeader: {
      color: palette.muted,
      ...fonts.bold,
      fontSize: s.font(12),
      paddingBottom: s(2),
      paddingTop: s(14),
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
      fontSize: s.font(12),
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
