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

import { FadeIn, motion } from '../animations/motion';
import { PopOnChange } from '../animations/PopOnChange';
import type { NotificationStatus } from '../api/notifications';
import type { ApiTransaction } from '../api/transactions';
import { BackButton } from '../components/BackButton';
import { CustomerHeader } from '../components/CustomerHeader';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SectionLabel } from '../components/SectionLabel';
import { useLedger } from '../hooks/useLedger';
import type { CustomersStackParamList } from '../navigation';
import { entryColors, fonts, palette, raisesBalance } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatIstTime, istDayKey, istDayLabel } from '../utils/datetime';
import { firstName, formatPhone } from '../utils/format';
import { shopEntryTitle } from '../utils/entryText';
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
  app_sent: { key: 'ledger.status.appSent', tone: 'teal' },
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
        <View style={[styles.content, styles.fallback]}>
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
      <FadeIn distance={12}>
        <CustomerHeader
          detail={customer.email}
          name={customer.name}
          onBack={navigation.goBack}
          subtitle={formatPhone(customer.phone)}
          tone={customer.tone}
        />
      </FadeIn>

      <FadeIn delay={motion.stagger} from="scale">
      <View accessible style={styles.big}>
        <Text style={styles.balanceLabel}>{balanceHeadline(customer.name, customer.shopBalance)}</Text>
        <PopOnChange style={styles.balanceAmountWrap} value={customer.shopBalance}>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[styles.balanceAmount, customer.shopBalance <= 0 && styles.balanceAmountSettled]}
          >
            {formatPaise(customer.shopBalance)}
          </Text>
        </PopOnChange>
        {/* Kaapy-paid udhaar the shop withdrew: its money is received; the customer pays Kaapy back. */}
        {customer.receivedFromKaapy > 0 ? (
          <Text style={styles.balanceNote}>
            {t('ledger.receivedFromKaapy', { amount: formatPaise(customer.receivedFromKaapy), name: firstName(customer.name) })}
          </Text>
        ) : null}
      </View>
      </FadeIn>

      <FadeIn delay={motion.stagger * 3} distance={12}>
        <SectionLabel>{t('ledger.entries')}</SectionLabel>
      </FadeIn>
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
          <FadeIn delay={Math.min(index, 8) * motion.stagger} distance={12}>
            <EntryRow entry={item} hideBalance={customer.receivedFromKaapy > 0 || customer.shopBalance !== customer.balance} isLast={index === section.data.length - 1} s={s} styles={styles} />
          </FadeIn>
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

      <View style={[styles.bottomBar, { paddingBottom: Math.max(s(26), insets.bottom) }]}>
        {/* You gave is orange, You got green: the two never look alike. */}
        <PrimaryButton
          color={entryColors.gave.main}
          icon={<ArrowUpRightIcon color={palette.onAccent} size={s(20)} strokeWidth={2.4} />}
          label={t('entry.youGave')}
          onPress={() => navigation.navigate('AddEntry', { customerId, type: 'gave' })}
          style={styles.bottomButton}
        />
        <PrimaryButton
          color={entryColors.got.main}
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
  hideBalance,
  isLast,
  s,
  styles,
}: {
  entry: ApiTransaction;
  /** Kaapy paid the shop for part of this khata: the running balance is the customer's, not the shop's, so it is left out. */
  hideBalance: boolean;
  isLast: boolean;
  s: Scale;
  styles: ReturnType<typeof createStyles>;
}) {
  const colors = entryColors[entry.type];
  const Arrow = raisesBalance(entry.type) ? ArrowUpRightIcon : ArrowDownLeftIcon;
  const title = shopEntryTitle(entry.type);
  const time = formatIstTime(entry.createdAt);
  // Interest: 2% of what was owed on the 1st; the shop keeps half.
  const detail =
    entry.type === 'interest' && typeof entry.shopShare === 'number'
      ? t('entry.interestShare', { amount: formatPaise(entry.shopShare) })
      : entry.type === 'kaapy_paid'
        ? t('entry.kaapyPaidNote')
        : entry.type === 'to_wallet'
          ? t('entry.toWalletNote')
          : entry.note;
  const after = hideBalance ? null : balanceLabel(entry.balanceAfter);
  const notice = NOTIFICATION_LABELS[entry.notification?.status ?? 'unknown'];

  return (
    <View
      accessible
      accessibilityLabel={[
        t('ledger.entryA11y', { amount: formatPaise(entry.amount), time, title }),
        detail,
        after,
        notice ? t(notice.key) : null,
      ]
        .filter(Boolean)
        .join('. ')}
      style={[styles.entryRow, !isLast && styles.entryDivider]}
    >
      <View style={styles.entryIcon}>
        <Arrow color={palette.accent} size={s(20)} strokeWidth={2.2} />
      </View>
      <View style={styles.entryCopy}>
        <Text style={styles.entryTitle}>{title}</Text>
        <Text numberOfLines={2} style={styles.entryMeta}>
          {detail ? `${time} · ${detail}` : time}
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
        {after ? <Text style={styles.entryBalance}>{after}</Text> : null}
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
      paddingBottom: s(16),
      paddingHorizontal: s(20),
    },
    fallback: {
      paddingTop: s(8),
    },
    // Design .big: muted label over a 40px centred amount.
    big: {
      alignItems: 'center',
      gap: s(2),
      paddingBottom: s(14),
      paddingTop: s(6),
    },
    balanceLabel: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      textAlign: 'center',
    },
    balanceNote: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(13),
      marginTop: s(6),
      textAlign: 'center',
    },
    balanceAmountWrap: {
      alignItems: 'center',
      alignSelf: 'stretch',
    },
    balanceAmount: {
      color: palette.due,
      ...fonts.extraBold,
      fontSize: s.font(40),
      textAlign: 'center',
    },
    balanceAmountSettled: {
      color: palette.teal,
    },
    // Design .cash: green tint card, green border, a green pill on the right.
    // Design .dh
    dayHeader: {
      color: palette.muted,
      ...fonts.bold,
      fontSize: s.font(12),
      paddingBottom: s(2),
      paddingTop: s(14),
    },
    // Design .r
    entryRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
      paddingVertical: s(12),
    },
    entryDivider: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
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
      fontSize: s.font(14),
      lineHeight: s.line(21),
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
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      textAlign: 'center',
    },
    // Design .ft
    bottomBar: {
      backgroundColor: palette.background,
      flexDirection: 'row',
      gap: s(10),
      paddingHorizontal: s(20),
      paddingTop: s(12),
    },
    bottomButton: {
      flex: 1,
    },
  });
}
