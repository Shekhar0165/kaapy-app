import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { NotificationStatus } from '../api/notifications';
import type { ApiTransaction } from '../api/transactions';
import { BackButton } from '../components/BackButton';
import { CustomerHeader } from '../components/CustomerHeader';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SectionLabel } from '../components/SectionLabel';
import { useLedger } from '../hooks/useLedger';
import type { CustomersStackParamList } from '../navigation';
import { entryColors, fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatIstTime, istDayKey, istDayLabel } from '../utils/datetime';
import { firstName, formatPhone } from '../utils/format';
import { formatPaise } from '../utils/money';
import { t } from '../i18n';
import { useTranslation } from 'react-i18next';

type Props = NativeStackScreenProps<CustomersStackParamList, 'Ledger'>;

type DaySection = { key: string; title: string; data: ApiTransaction[] };

function balanceHeadline(name: string, balance: number): string {
  if (balance > 0) return t('ledger.owesYou', { name: firstName(name) });
  if (balance < 0) return t('ledger.paidAdvance', { name: firstName(name) });
  return t('ledger.allSettled', { name: firstName(name) });
}

// Small, quiet status under each entry. Never red, never an error icon.
// 'skipped' (messages turned off in Settings) and 'unknown' show nothing.
const NOTIFICATION_LABELS: Record<NotificationStatus, { key: string; tone: 'muted' | 'teal' } | null> = {
  email_sent: { key: 'ledger.status.emailSent', tone: 'teal' },
  not_delivered: { key: 'ledger.status.notDelivered', tone: 'muted' },
  pending: { key: 'ledger.status.sending', tone: 'muted' },
  skipped: null,
  sms_sent: { key: 'ledger.status.smsSent', tone: 'teal' },
  unknown: null,
};

function balanceLabel(balance: number): string {
  return balance < 0
    ? t('ledger.advanceAfter', { amount: formatPaise(balance) })
    : t('ledger.balanceAfter', { amount: formatPaise(balance) });
}

/** Entries are newest first, so each IST day's group is contiguous. */
function groupByDay(entries: ApiTransaction[]): DaySection[] {
  const sections: DaySection[] = [];
  for (const entry of entries) {
    const key = istDayKey(entry.createdAt);
    const last = sections[sections.length - 1];
    if (last?.key === key) last.data.push(entry);
    else sections.push({ data: [entry], key, title: istDayLabel(key) });
  }
  return sections;
}

export function LedgerScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const styles = createStyles(s);
  useTranslation();
  const { customerId } = route.params;
  const ledger = useLedger(customerId);
  const { customer, entries, status } = ledger;
  const sections = useMemo(() => groupByDay(entries), [entries]);

  if (!customer) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <BackButton onPress={navigation.goBack} />
          {status === 'loading' ? (
            <ActivityIndicator accessibilityLabel={t('ledger.loadingCustomer')} color={palette.accent} style={styles.loading} />
          ) : status === 'error' ? (
            <View style={styles.errorState}>
              <Text style={styles.empty}>{ledger.error ?? t('ledger.loadCustomerFailed')}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={ledger.retry} />
            </View>
          ) : (
            <Text style={styles.empty}>{t('ledger.notFound')}</Text>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const header = (
    <View>
      <CustomerHeader
        detail={customer.email}
        name={customer.name}
        onBack={navigation.goBack}
        subtitle={formatPhone(customer.phone)}
        tone={customer.tone}
      />

      <View accessible style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>{balanceHeadline(customer.name, customer.balance)}</Text>
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          style={[styles.balanceAmount, customer.balance <= 0 && styles.balanceAmountSettled]}
        >
          {formatPaise(customer.balance)}
        </Text>
      </View>

      <SectionLabel style={styles.sectionLabel}>{t('ledger.entries')}</SectionLabel>
    </View>
  );

  let emptyState;
  if (status === 'loading') {
    emptyState = <ActivityIndicator accessibilityLabel={t('ledger.loadingEntries')} color={palette.accent} style={styles.loading} />;
  } else if (status === 'error') {
    emptyState = (
      <View style={styles.errorState}>
        <Text style={styles.empty}>{ledger.error ?? t('ledger.loadEntriesFailed')}</Text>
        <PrimaryButton label={t('common.tryAgain')} onPress={ledger.retry} />
      </View>
    );
  } else {
    emptyState = (
      <Text style={styles.empty}>{t('ledger.empty')}</Text>
    );
  }

  const footer = ledger.isLoadingMore ? (
    <ActivityIndicator accessibilityLabel={t('ledger.loadingOlder')} color={palette.accent} style={styles.footer} />
  ) : ledger.loadMoreError ? (
    <Pressable accessibilityRole="button" onPress={ledger.loadMore} style={styles.footer}>
      <Text style={styles.footerError}>{t('ledger.loadOlderFailed')}</Text>
    </Pressable>
  ) : undefined;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <SectionList
        contentContainerStyle={styles.content}
        keyExtractor={(entry) => entry.id}
        ListEmptyComponent={emptyState}
        ListFooterComponent={footer}
        ListHeaderComponent={header}
        onEndReached={ledger.loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            colors={[palette.accent]}
            onRefresh={ledger.refresh}
            refreshing={ledger.isRefreshing}
            tintColor={palette.accent}
          />
        }
        renderItem={({ item, index, section }) => (
          <EntryRow entry={item} isLast={index === section.data.length - 1} s={s} styles={styles} />
        )}
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={styles.dayHeader}>
            {section.title}
          </Text>
        )}
        sections={status === 'ready' ? sections : []}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
      />

      <View style={[styles.bottomBar, { paddingBottom: Math.max(s(24), insets.bottom) }]}>
        <PrimaryButton
          icon={<ArrowUpRightIcon color={palette.onAccent} size={s(20)} strokeWidth={2.4} />}
          label={t('entry.youGave')}
          onPress={() => navigation.navigate('AddEntry', { customerId, type: 'gave' })}
          style={styles.bottomButton}
        />
        <PrimaryButton
          color={palette.teal}
          icon={<ArrowDownLeftIcon color={palette.onAccent} size={s(20)} strokeWidth={2.4} />}
          label={t('entry.youGot')}
          onPress={() => navigation.navigate('AddEntry', { customerId, type: 'got' })}
          style={styles.bottomButton}
        />
      </View>
    </SafeAreaView>
  );
}

function EntryRow({
  entry,
  isLast,
  s,
  styles,
}: {
  entry: ApiTransaction;
  isLast: boolean;
  s: Scale;
  styles: ReturnType<typeof createStyles>;
}) {
  const colors = entryColors[entry.type];
  const Arrow = entry.type === 'gave' ? ArrowUpRightIcon : ArrowDownLeftIcon;
  const title = entry.type === 'gave' ? t('entry.youGave') : t('entry.youGot');
  const time = formatIstTime(entry.createdAt);
  const after = balanceLabel(entry.balanceAfter);
  const notice = NOTIFICATION_LABELS[entry.notification?.status ?? 'unknown'];

  return (
    <View
      accessible
      accessibilityLabel={[
        t('ledger.entryA11y', { amount: formatPaise(entry.amount), time, title }),
        entry.note,
        after,
        notice ? t(notice.key) : null,
      ]
        .filter(Boolean)
        .join('. ')}
      style={[styles.entryRow, !isLast && styles.entryDivider]}
    >
      <View style={[styles.entryIcon, { backgroundColor: colors.soft }]}>
        <Arrow color={colors.main} size={s(20)} strokeWidth={2.2} />
      </View>
      <View style={styles.entryCopy}>
        <Text style={styles.entryTitle}>{title}</Text>
        <Text numberOfLines={1} style={styles.entryMeta}>
          {entry.note ? `${time} · ${entry.note}` : time}
        </Text>
        {notice ? (
          <Text style={[styles.notice, notice.tone === 'teal' ? styles.noticeTeal : null]}>
            {t(notice.key)}
          </Text>
        ) : null}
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
      paddingTop: s(24),
    },
    balanceCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.hero,
      borderWidth: 1,
      gap: s(2),
      marginTop: s(16),
      paddingHorizontal: s(20),
      paddingVertical: s(18),
    },
    balanceLabel: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(14),
    },
    balanceAmount: {
      color: palette.accent,
      ...fonts.extraBold,
      fontSize: s.font(38),
      letterSpacing: -1,
    },
    balanceAmountSettled: {
      color: palette.teal,
    },
    sectionLabel: {
      marginTop: s(20),
    },
    dayHeader: {
      color: palette.muted,
      ...fonts.semiBold,
      fontSize: s.font(13),
      paddingBottom: s(2),
      paddingTop: s(14),
    },
    entryRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
      minHeight: s(68),
      paddingVertical: s(8),
    },
    entryDivider: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
    },
    entryIcon: {
      alignItems: 'center',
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
      ...fonts.bold,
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
      ...fonts.extraBold,
      fontSize: s.font(17),
    },
    notice: {
      color: palette.muted,
      ...fonts.semiBold,
      fontSize: s.font(12),
    },
    noticeTeal: {
      color: palette.teal,
    },
    entryBalance: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
    },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(22),
      paddingVertical: s(24),
      textAlign: 'center',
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
      color: palette.accent,
      ...fonts.semiBold,
      fontSize: s.font(14),
      textAlign: 'center',
    },
    bottomBar: {
      backgroundColor: palette.surface,
      borderTopColor: palette.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      paddingHorizontal: s(20),
      paddingTop: s(12),
    },
    bottomButton: {
      flex: 1,
    },
  });
}
