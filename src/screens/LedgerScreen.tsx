import { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { FadeIn, motion, ScalePressable } from '../animations/motion';
import { PopOnChange } from '../animations/PopOnChange';
import { remindCustomerCredit } from '../api/customers';
import { friendlyErrorMessage, parseApiError } from '../api/errors';
import type { NotificationStatus } from '../api/notifications';
import type { ApiTransaction } from '../api/transactions';
import { BackButton } from '../components/BackButton';
import { AmountCard } from '../components/AmountCard';
import { CustomerHeader } from '../components/CustomerHeader';
import { ArrowDownLeftIcon, ArrowUpRightIcon, BellIcon, WalletIcon } from '../components/icons';
import { usePopup } from '../components/Popup';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { TipBubble, useOneTimeTip } from '../components/ShopWelcome';
import { Bone, BoneCircle, BoneRows, Skeleton, SkeletonListFooter } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { SectionLabel } from '../components/SectionLabel';
import { useLedger } from '../hooks/useLedger';
import type { CustomersScreenProps } from '../navigation';
import { entryColors, fonts, palette, radius, raisesBalance } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatIstTime, istDayKey, istDayLabel } from '../utils/datetime';
import { firstName, formatPhone } from '../utils/format';
import { shopEntryTitle } from '../utils/entryText';
import { formatPaise } from '../utils/money';
import { checkSpend } from '../utils/spend';
import { t } from '../i18n';
import { useTranslation } from 'react-i18next';

type Props = CustomersScreenProps<'Ledger'>;

type DaySection = { key: string; title: string; data: ApiTransaction[] };

function balanceHeadline(name: string, balance: number): string {
  if (balance > 0) return t('ledger.owesYou', { name: firstName(name) });
  if (balance < 0) return t('ledger.paidAdvance', { name: firstName(name) });
  return t('ledger.allSettled', { name: firstName(name) });
}

// Small, quiet status under each entry. Never red, never an error icon.
// 'skipped' (messages turned off in Settings) and 'unknown' show nothing.
export const NOTIFICATION_LABELS: Record<NotificationStatus, { key: string; tone: 'muted' | 'teal' } | null> = {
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
  const { showPopup } = usePopup();
  const { showToast } = useToast();
  const [reminder, setReminder] = useState<'idle' | 'sending' | 'sent'>('idle');
  const khataTip = useOneTimeTip('khata', status === 'ready');

  if (!customer) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={[styles.content, styles.fallback]}>
          <BackButton onPress={navigation.goBack} />
          {status === 'loading' ? (
            <Skeleton label={t('ledger.loadingCustomer')} style={styles.skeleton}>
              {/* Customer header, then the balance, then entries. */}
              <View style={styles.skeletonHeader}>
                <BoneCircle size={56} />
                <View style={styles.skeletonHeaderText}>
                  <Bone height={18} width="70%" />
                  <Bone width="45%" />
                </View>
              </View>
              <View style={styles.skeletonBalance}>
                <Bone width="35%" />
                <Bone height={40} width="50%" />
              </View>
              <BoneRows amount avatar={false} count={4} />
            </Skeleton>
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

  const name = firstName(customer.name);
  // Udhaar is checked only for customers with the Kaapy app (credit null: no app, no limit).
  const credit = customer.credit ?? null;
  const spend = credit ? checkSpend(credit, customer.balance, null) : null;
  const canGive = !spend || spend.maxEntry > 0;
  const creditOff = credit?.status === 'off';

  const addEntry = (type: 'gave' | 'got') => navigation.navigate('AddEntry', { customerId, type });

  async function remind() {
    if (reminder !== 'idle') return;
    setReminder('sending');
    try {
      await remindCustomerCredit(customerId);
      setReminder('sent');
      showToast(t('ledger.remindSent', { name }));
    } catch (failure) {
      const { code } = parseApiError(failure);
      if (code === 'reminder_too_soon') {
        setReminder('sent');
        showToast(t('ledger.remindTooSoon', { name }));
      } else if (code === 'credit_already_on') {
        setReminder('idle');
        showToast(t('ledger.remindAlreadyOn', { name }));
        ledger.refresh();
      } else {
        setReminder('idle');
        showToast(code === 'customer_unreachable' ? t('ledger.remindUnreachable', { name }) : friendlyErrorMessage(failure, 'ledger.remindFailed'));
      }
    }
  }

  // You gave when udhaar isn't possible: say why (and what can be done) instead of a form that can't be saved.
  function explainNoUdhaar() {
    showPopup({
      icon: 'wallet',
      message: creditOff ? t('ledger.creditOffBox', { name }) : t('ledger.cantTakeMore', { name }),
      primary: creditOff && reminder === 'idle'
        ? { label: t('ledger.remind', { name }), onPress: remind }
        : { label: t('ledger.recordPayment'), onPress: () => addEntry('got') },
      alternate: creditOff && reminder === 'idle' ? { label: t('ledger.recordPayment'), onPress: () => addEntry('got') } : undefined,
      secondary: { label: t('common.cancel') },
      title: creditOff ? t('ledger.noUdhaarTitle', { name }) : t('ledger.limitTitle', { name }),
      tone: 'gold',
    });
  }

  const creditBox = !spend ? null : creditOff ? (
    <View style={styles.creditBox}>
      <View style={styles.creditBoxRow}>
        <WalletIcon color={palette.onGold} size={s(20)} />
        <Text style={styles.creditBoxText}>
          {spend.maxEntry > 0
            ? t('ledger.creditOffAdvance', { amount: formatPaise(spend.maxEntry), name })
            : t('ledger.creditOffBox', { name })}
        </Text>
      </View>
      <SecondaryButton
        disabled={reminder !== 'idle'}
        icon={<BellIcon color={palette.text} size={s(18)} />}
        label={reminder === 'sending' ? t('ledger.reminding') : reminder === 'sent' ? t('ledger.reminded') : t('ledger.remind', { name })}
        onPress={remind}
      />
    </View>
  ) : (
    <Text style={[styles.creditLine, !canGive && styles.creditLineNone]}>
      {canGive
        ? t('ledger.canTakeMore', { amount: formatPaise(spend.maxEntry), name })
        : t('ledger.cantTakeMore', { name })}
    </Text>
  );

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
      <PopOnChange value={customer.shopBalance}>
        <AmountCard
          align="center"
          amount={formatPaise(customer.shopBalance)}
          label={balanceHeadline(customer.name, customer.shopBalance)}
          tone={customer.shopBalance > 0 ? 'due' : 'good'}
        >
          {/* Kaapy-paid udhaar the shop withdrew: its money is received; the customer pays Kaapy back. */}
          {customer.receivedFromKaapy > 0 ? (
            <Text style={styles.balanceNote}>
              {t('ledger.receivedFromKaapy', { amount: formatPaise(customer.receivedFromKaapy), name: firstName(customer.name) })}
            </Text>
          ) : null}
        </AmountCard>
      </PopOnChange>
      </FadeIn>

      {creditBox ? (
        <FadeIn delay={motion.stagger * 2} distance={12}>
          {creditBox}
        </FadeIn>
      ) : null}

      <FadeIn delay={motion.stagger * 3} distance={12}>
        <SectionLabel>{t('ledger.entries')}</SectionLabel>
      </FadeIn>
    </View>
  );

  let emptyState;
  if (status === 'loading') {
    emptyState = (
      <Skeleton label={t('ledger.loadingEntries')}>
        <BoneRows avatar={false} count={5} />
      </Skeleton>
    );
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
    <SkeletonListFooter avatar={false} label={t('ledger.loadingOlder')} />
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
        renderItem={({ item, index, section }) => {
          const { ref } = item;
          return (
            <FadeIn delay={Math.min(index, 8) * motion.stagger} distance={12}>
              <EntryRow
                entry={item}
                hideBalance={customer.receivedFromKaapy > 0 || customer.shopBalance !== customer.balance}
                isLast={index === section.data.length - 1}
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
        sections={status === 'ready' ? sections : []}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
      />

      {khataTip.show ? (
        <TipBubble onDismiss={khataTip.dismiss}>
          {t('tips.khataGave')}
          <Text style={styles.tipBold}>{t('entry.youGave')}</Text>
          {t('tips.khataGaveEnd')}
          {t('tips.khataGot')}
          <Text style={styles.tipBold}>{t('entry.youGot')}</Text>
          {t('tips.khataGotEnd')}
          {t('tips.khataColours')}
        </TipBubble>
      ) : null}

      <View style={[styles.bottomBar, { paddingBottom: Math.max(s(26), insets.bottom) }]}>
        {/* You gave is orange, You got green: the two never look alike. */}
        <PrimaryButton
          color={entryColors.gave.main}
          icon={<ArrowUpRightIcon color={palette.onAccent} size={s(20)} strokeWidth={2.4} />}
          label={t('entry.youGave')}
          onPress={canGive ? () => addEntry('gave') : explainNoUdhaar}
          style={[styles.bottomButton, !canGive && styles.bottomButtonDimmed]}
        />
        <PrimaryButton
          color={entryColors.got.main}
          icon={<ArrowDownLeftIcon color={palette.onAccent} size={s(20)} strokeWidth={2.4} />}
          label={t('entry.youGot')}
          onPress={() => addEntry('got')}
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
  onOpen,
  s,
  styles,
}: {
  entry: ApiTransaction;
  /** Opens the entry's details (entries with a transaction ID). */
  onOpen?: () => void;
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

  const label = [
    t('ledger.entryA11y', { amount: formatPaise(entry.amount), time, title }),
    detail,
    after,
    notice ? t(notice.key) : null,
  ]
    .filter(Boolean)
    .join('. ');
  const content = (
    <>
      <View style={[styles.entryIcon, { backgroundColor: colors.soft }]}>
        <Arrow color={colors.main} size={s(20)} strokeWidth={2.2} />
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
    </>
  );
  const style = [styles.entryRow, !isLast && styles.entryDivider];
  if (onOpen) {
    return (
      <ScalePressable
        accessibilityLabel={label}
        accessibilityRole="button"
        onPress={onOpen}
        scaleTo={0.98}
        style={({ pressed }) => [...style, pressed && styles.entryPressed]}
      >
        {content}
      </ScalePressable>
    );
  }
  return (
    <View accessible accessibilityLabel={label} style={style}>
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
      paddingBottom: s(16),
      paddingHorizontal: s(20),
    },
    fallback: {
      paddingTop: s(8),
    },
    balanceNote: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(13),
      marginTop: s(6),
      textAlign: 'center',
    },
    // Design .cash: green tint card, green border, a green pill on the right.
    // Design .dh
    dayHeader: {
      color: palette.muted,
      ...fonts.bold,
      fontSize: s.font(13),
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
    entryPressed: {
      opacity: 0.75,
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
    notice: {
      color: palette.muted,
      ...fonts.semiBold,
      fontSize: s.font(13),
    },
    noticeTeal: {
      color: palette.teal,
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
    skeleton: {
      alignSelf: 'stretch',
      gap: s(20),
      marginTop: s(16),
    },
    skeletonHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(14),
    },
    skeletonHeaderText: {
      flex: 1,
      gap: s(10),
    },
    skeletonBalance: {
      alignItems: 'center',
      gap: s(10),
      paddingVertical: s(12),
    },
    tipBold: {
      ...fonts.extraBold,
    },
    // Still pressable: it explains why udhaar can't be given.
    bottomButtonDimmed: {
      opacity: 0.45,
    },
    creditBox: {
      backgroundColor: palette.goldSoft,
      borderColor: palette.gold,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(12),
      marginBottom: s(14),
      padding: s(14),
    },
    creditBoxRow: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: s(10),
    },
    creditBoxText: {
      color: palette.text,
      flex: 1,
      ...fonts.medium,
      fontSize: s.font(14),
      lineHeight: s.line(20),
    },
    creditLine: {
      color: palette.accent,
      ...fonts.semiBold,
      fontSize: s.font(14),
      marginBottom: s(12),
      textAlign: 'center',
    },
    creditLineNone: {
      color: palette.dueDeep,
    },
  });
}
