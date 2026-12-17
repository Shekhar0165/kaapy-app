import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { FadeIn, motion, ScalePressable } from '../animations/motion';
import type { RecordComplaint } from '../api/complaints';
import { friendlyErrorMessage, parseApiError } from '../api/errors';
import { fetchShopRecord, type RecordDetails, type RelatedRecord } from '../api/history';
import type { NotificationStatus } from '../api/notifications';
import { complaintStatusText, complaintWho, StatusPill } from '../components/ComplaintParts';
import { periodMonth } from '../components/KaapyScoreCard';
import { AlertIcon, ChevronRightIcon, CopyIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenHeader } from '../components/ScreenHeader';
import { SecondaryButton } from '../components/SecondaryButton';
import { SectionLabel } from '../components/SectionLabel';
import { Bone, BoneCard, Skeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { fetchCustomerRecord } from '../customer/api';
import { t } from '../i18n';
import type { RootStackParamList } from '../navigation';
import { entryColors, fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { copyText } from '../utils/clipboard';
import { formatIstDateTime } from '../utils/datetime';
import { recordTitle, type TransactionViewer } from '../utils/entryText';
import { formatPaise } from '../utils/money';
import { NOTIFICATION_LABELS } from './LedgerScreen';

/**
 * Transaction details: one record (entry, online payment, withdrawal or
 * Kaapy cash-out) by its short ID, for the shop or the customer. Opened by
 * tapping a row in History, a khata, Payments or Withdrawals.
 */

export type { TransactionViewer };
export { recordTitle };

type Props = NativeStackScreenProps<RootStackParamList, 'TransactionDetails'> & { viewer: TransactionViewer };

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; record: RecordDetails }
  | { status: 'notFound' }
  | { status: 'error'; message: string };

/** The big amount's colour: the entry's own colour; payouts green once paid, red if they failed. */
function amountColor(record: RecordDetails): string {
  if (record.source === 'entry' && record.type) return entryColors[record.type].main;
  if (record.status === 'paid') return palette.teal;
  if (record.status === 'failed') return palette.danger;
  return palette.text;
}

function statusText(record: RecordDetails): string | null {
  if (!record.status) return null;
  return record.source === 'payment' ? t(`payments.status.${record.status}`) : t(`withdraw.status.${record.status}`);
}

/** "Due ₹500", "Advance ₹200" or "All settled": the same words as the khata rows. */
function balanceText(balance: number): string {
  if (balance > 0) return t('ledger.balanceAfter', { amount: formatPaise(balance) });
  if (balance < 0) return t('ledger.advanceAfter', { amount: formatPaise(balance) });
  return t('txn.settled');
}

/** "December 2026" from "2026-12". */
function periodText(period: string): string {
  const year = period.split('-')[0];
  return `${periodMonth(period)} ${year}`.trim();
}

/** "How the money moved", in plain words; only what applies. */
export function moneyMovedLines(record: RecordDetails, viewer: TransactionViewer): string[] {
  const lines: string[] = [];
  const amount = (paise: number) => formatPaise(paise);
  const moved = record.moneyMoved;
  if (record.source === 'entry' && moved) {
    const name = record.customer?.name ?? '';
    if (viewer === 'shop') {
      if (moved.kaapyPaidShop) lines.push(t('txn.forShop.kaapyPaid', { amount: amount(moved.kaapyPaidShop) }));
      if (moved.walletPaid) lines.push(t('txn.forShop.walletPaid', { amount: amount(moved.walletPaid), name }));
      if (moved.cashBackFromShopWallet) lines.push(t('txn.forShop.takenBack', { amount: amount(moved.cashBackFromShopWallet) }));
      if (moved.toCustomerWallet) lines.push(t('txn.forShop.toWallet', { amount: amount(moved.toCustomerWallet), name }));
    } else {
      // The shop's own Kaapy money (cash taken for Kaapy-paid udhaar) is not the customer's business.
      if (moved.kaapyPaidShop) lines.push(t('txn.forCustomer.kaapyPaid', { amount: amount(moved.kaapyPaidShop) }));
      if (moved.walletPaid) lines.push(t('txn.forCustomer.walletPaid', { amount: amount(moved.walletPaid) }));
      if (moved.toCustomerWallet) lines.push(t('txn.forCustomer.toWallet', { amount: amount(moved.toCustomerWallet) }));
    }
  }
  if (record.source === 'entry' && record.type === 'interest') {
    if (viewer === 'shop' && typeof record.shopShare === 'number') {
      lines.push(t('txn.forShop.interestKeep', { amount: amount(record.shopShare) }));
    }
    if (viewer === 'shop' && typeof record.kaapyShare === 'number') {
      lines.push(t('txn.forShop.interestKaapy', { amount: amount(record.kaapyShare) }));
    }
  }
  if (record.source === 'payment' && record.allocation) {
    const split = record.allocation;
    if (split.kaapyDebt > 0) lines.push(t('txn.forCustomer.toKaapy', { amount: amount(split.kaapyDebt) }));
    for (const share of split.shops) {
      if (share.amount > 0) lines.push(t('txn.forCustomer.toShop', { amount: amount(share.amount), shop: share.shopName }));
    }
    if (split.wallet > 0) lines.push(t('txn.forCustomer.toYourWallet', { amount: amount(split.wallet) }));
  }
  if (record.source === 'withdrawal' || record.source === 'cash_out') {
    if (record.bank) lines.push(t('withdraw.to', { bank: record.bank.bankName, last4: record.bank.accountNumberLast4 }));
    if (record.feesDeducted && record.feesDeducted > 0) {
      lines.push(t('withdraw.feesKept', { amount: amount(record.feesDeducted) }));
    }
    if (typeof record.netAmount === 'number' && record.netAmount !== record.amount) {
      lines.push(t('history.youGet', { amount: amount(record.netAmount) }));
    }
    if (record.status === 'paid') {
      const paid = record.paidAt ?? record.payBy;
      if (paid) lines.push(t('withdraw.paidOn', { time: formatIstDateTime(paid) }));
      if (record.paymentReference) lines.push(t('withdraw.reference', { reference: record.paymentReference }));
    } else if (record.status === 'failed') {
      if (record.failureReason) lines.push(t('withdraw.failedReason', { reason: record.failureReason }));
    } else if (record.payBy) {
      lines.push(t('withdraw.payBy', { time: formatIstDateTime(record.payBy) }));
    }
  }
  return lines;
}

/** Shared by the shop's and the customer's stacks; `viewer` picks the API and the words. */
export function TransactionDetailsScreen({ navigation, route, viewer }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t: translate } = useTranslation();
  const { showToast } = useToast();
  const { ref, fromKhata } = route.params;
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const record = await (viewer === 'shop' ? fetchShopRecord(ref) : fetchCustomerRecord(ref));
      setState({ record, status: 'ready' });
    } catch (error) {
      if (parseApiError(error).status === 404) setState({ status: 'notFound' });
      else setState({ message: friendlyErrorMessage(error, 'txn.loadFailed'), status: 'error' });
    }
  }, [ref, viewer]);

  useEffect(() => {
    load();
  }, [load]);

  // Back from Report a problem or a complaint: fetch again quietly (its complaints may have changed).
  const loaded = useRef(false);
  loaded.current = state.status === 'ready';
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        if (!loaded.current) return;
        (viewer === 'shop' ? fetchShopRecord(ref) : fetchCustomerRecord(ref))
          .then((record) => setState({ record, status: 'ready' }))
          .catch(() => undefined);
      }),
    [navigation, ref, viewer],
  );

  const header = <ScreenHeader onBack={navigation.goBack} title={translate('txn.title')} />;

  let body: ReactNode;
  if (state.status === 'loading') {
    // Hero card, the ID row and a details card, like the screen it turns into.
    body = (
      <Skeleton label={translate('common.loading')} style={styles.stack}>
        <BoneCard style={styles.heroSkeleton}>
          <Bone width="40%" />
          <Bone height={34} width="55%" />
          <Bone height={10} width="45%" />
        </BoneCard>
        <BoneCard>
          <Bone width="30%" />
          <Bone height={16} width="60%" />
        </BoneCard>
        <BoneCard>
          <Bone width="80%" />
          <Bone width="65%" />
          <Bone width="50%" />
        </BoneCard>
      </Skeleton>
    );
  } else if (state.status === 'notFound') {
    body = <Text style={styles.message}>{translate('txn.notFound')}</Text>;
  } else if (state.status === 'error') {
    body = (
      <View style={styles.errorState}>
        <Text style={styles.message}>{state.message}</Text>
        <PrimaryButton label={translate('common.tryAgain')} onPress={load} />
      </View>
    );
  } else {
    const { record } = state;
    const openKhata =
      record.source === 'entry' && record.customer && !fromKhata
        ? () => {
            const khataId = record.customer!.id;
            if (viewer === 'shop') {
              navigation.navigate('MainTabs', {
                params: { initial: false, params: { customerId: khataId }, screen: 'Ledger' },
                screen: 'Customers',
              });
            } else {
              navigation.navigate('CustomerKhata', { khataId });
            }
          }
        : undefined;
    body = (
      <RecordView
        onCopied={() => showToast(translate('txn.copied'))}
        onOpenKhata={openKhata}
        onOpenComplaint={(complaintRef) => navigation.navigate('ComplaintDetails', { ref: complaintRef })}
        onOpenRelated={(next) => navigation.push('TransactionDetails', { ref: next })}
        onReport={() => navigation.navigate('ReportProblem', { ref: record.ref })}
        record={record}
        s={s}
        styles={styles}
        viewer={viewer}
      />
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {header}
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

/** The shop's stack. */
export function ShopTransactionDetailsScreen(props: NativeStackScreenProps<RootStackParamList, 'TransactionDetails'>) {
  return <TransactionDetailsScreen {...props} viewer="shop" />;
}

/** The customer's stack. */
export function CustomerTransactionDetailsScreen(props: NativeStackScreenProps<RootStackParamList, 'TransactionDetails'>) {
  return <TransactionDetailsScreen {...props} viewer="customer" />;
}

type Styles = ReturnType<typeof createStyles>;

function RecordView({
  record,
  viewer,
  onCopied,
  onOpenComplaint,
  onOpenKhata,
  onOpenRelated,
  onReport,
  s,
  styles,
}: {
  record: RecordDetails;
  viewer: TransactionViewer;
  onCopied: () => void;
  onOpenComplaint: (ref: string) => void;
  onOpenKhata?: () => void;
  onOpenRelated: (ref: string) => void;
  onReport: () => void;
  s: Scale;
  styles: Styles;
}) {
  const { t: translate } = useTranslation();
  const title = recordTitle(record, viewer);
  const color = amountColor(record);
  const status = statusText(record);
  const when = formatIstDateTime(record.at);

  // Details: who it was with, the note, and the khata's balance right after it.
  const rows: { label: string; value: string }[] = [];
  if (viewer === 'customer' && record.shop?.name && record.source !== 'payment') {
    rows.push({ label: translate('txn.shop'), value: record.shop.name });
  }
  if (viewer === 'shop' && record.customer?.name) rows.push({ label: translate('txn.customer'), value: record.customer.name });
  if (record.source === 'entry' && record.type === 'interest' && record.interestPeriod) {
    rows.push({ label: translate('txn.month'), value: periodText(record.interestPeriod) });
  }
  if (record.note) rows.push({ label: translate('txn.note'), value: record.note });
  if (typeof record.balanceAfter === 'number') {
    rows.push({ label: translate('txn.balanceAfter'), value: balanceText(record.balanceAfter) });
  }
  if (viewer === 'shop' && record.notification) {
    const notice = NOTIFICATION_LABELS[record.notification.status as NotificationStatus];
    rows.push({ label: translate('txn.notification'), value: notice ? translate(notice.key) : translate('txn.notNotified') });
  }

  const moved = moneyMovedLines(record, viewer);
  const related = record.related ?? [];
  const complaints = record.complaints ?? [];
  const canReport = Boolean(record.canComplain?.shop || record.canComplain?.kaapy);

  function copy() {
    copyText(record.ref);
    onCopied();
  }

  return (
    <View style={styles.stack}>
      <FadeIn from="scale">
        <View accessible accessibilityLabel={[title, formatPaise(record.amount), status, when].filter(Boolean).join('. ')} style={styles.hero}>
          <Text style={styles.heroLabel}>{title}</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.heroAmount, { color }]}>
            {formatPaise(record.amount)}
          </Text>
          {status ? (
            <Text
              style={[
                styles.status,
                record.status === 'paid' ? styles.statusPaid : record.status === 'failed' ? styles.statusFailed : styles.statusWaiting,
              ]}
            >
              {status}
            </Text>
          ) : null}
          <Text style={styles.heroWhen}>{when}</Text>
        </View>
      </FadeIn>

      <FadeIn delay={motion.stagger} distance={10}>
        <View style={[styles.card, styles.idRow]}>
          <View style={styles.idCopy}>
            <Text style={styles.rowLabel}>{translate('txn.id')}</Text>
            <Text selectable style={styles.idValue}>
              {record.ref}
            </Text>
          </View>
          <ScalePressable
            accessibilityLabel={translate('txn.copyA11y', { ref: record.ref })}
            accessibilityRole="button"
            hitSlop={8}
            onPress={copy}
            style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
          >
            <CopyIcon color={palette.accent} size={s(16)} strokeWidth={2.2} />
            <Text style={styles.copyText}>{translate('txn.copy')}</Text>
          </ScalePressable>
        </View>
      </FadeIn>

      {rows.length > 0 ? (
        <FadeIn delay={motion.stagger * 2} distance={10}>
          <SectionLabel style={styles.sectionLabel}>{translate('txn.details')}</SectionLabel>
          <View style={styles.card}>
            {rows.map((row, index) => (
              <View
                accessible
                accessibilityLabel={`${row.label}: ${row.value}`}
                key={row.label}
                style={[styles.detailRow, index < rows.length - 1 && styles.divider]}
              >
                <Text style={styles.rowLabel}>{row.label}</Text>
                <Text style={styles.rowValue}>{row.value}</Text>
              </View>
            ))}
          </View>
        </FadeIn>
      ) : null}

      {moved.length > 0 ? (
        <FadeIn delay={motion.stagger * 3} distance={10}>
          <SectionLabel style={styles.sectionLabel}>{translate('txn.moneyMoved')}</SectionLabel>
          <View style={styles.card}>
            {moved.map((line, index) => (
              <View key={`${index}-${line}`} style={[styles.movedRow, index < moved.length - 1 && styles.divider]}>
                <View style={styles.dot} />
                <Text style={styles.movedText}>{line}</Text>
              </View>
            ))}
          </View>
        </FadeIn>
      ) : null}

      {related.length > 0 ? (
        <FadeIn delay={motion.stagger * 4} distance={10}>
          <SectionLabel style={styles.sectionLabel}>{translate('txn.related')}</SectionLabel>
          <View style={styles.card}>
            {related.map((item, index) => (
              <RelatedRow
                isLast={index === related.length - 1}
                item={item}
                key={item.ref ?? `${item.source}-${index}`}
                onOpen={onOpenRelated}
                s={s}
                styles={styles}
                viewer={viewer}
              />
            ))}
          </View>
        </FadeIn>
      ) : null}

      {complaints.length > 0 ? (
        <FadeIn delay={motion.stagger * 5} distance={10}>
          <SectionLabel style={styles.sectionLabel}>{translate('complaint.section')}</SectionLabel>
          <View style={styles.card}>
            {complaints.map((item, index) => (
              <ComplaintLink
                isLast={index === complaints.length - 1}
                item={item}
                key={item.ref}
                onOpen={onOpenComplaint}
                record={record}
                s={s}
                styles={styles}
                viewer={viewer}
              />
            ))}
          </View>
        </FadeIn>
      ) : null}

      {/* Actions at the bottom: Open khata, Report a problem. */}
      {onOpenKhata || canReport ? (
        <View style={styles.actions}>
          {onOpenKhata ? <SecondaryButton label={translate('txn.openKhata')} onPress={onOpenKhata} /> : null}
          {canReport ? (
            <ScalePressable
              accessibilityRole="button"
              onPress={onReport}
              style={({ pressed }) => [styles.reportButton, pressed && styles.pressed]}
            >
              <AlertIcon color={palette.danger} size={s(18)} strokeWidth={2.2} />
              <Text style={styles.reportText}>{translate('complaint.reportProblem')}</Text>
            </ScalePressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** One of the viewer's complaints about this record: "Sent to Sharma Store · Open". */
function ComplaintLink({
  item,
  record,
  isLast,
  onOpen,
  s,
  styles,
  viewer,
}: {
  item: RecordComplaint;
  record: RecordDetails;
  isLast: boolean;
  onOpen: (ref: string) => void;
  s: Scale;
  styles: Styles;
  viewer: TransactionViewer;
}) {
  const { t: translate } = useTranslation();
  const who = complaintWho(
    {
      customer: record.customer ? { name: record.customer.name } : null,
      raisedBy: item.raisedBy,
      sentTo: item.sentTo,
      shop: record.shop ?? null,
    },
    viewer,
  );
  return (
    <ScalePressable
      accessibilityLabel={translate('complaint.rowLine', { status: complaintStatusText(item.status), who })}
      accessibilityRole="button"
      onPress={() => onOpen(item.ref)}
      scaleTo={0.98}
      style={({ pressed }) => [styles.relatedRow, !isLast && styles.divider, pressed && styles.pressed]}
    >
      <View style={styles.relatedCopy}>
        <Text style={styles.relatedTitle}>{who}</Text>
        <Text style={styles.relatedRef}>{item.ref}</Text>
      </View>
      <StatusPill status={item.status} />
      <ChevronRightIcon color={palette.muted} size={s(18)} strokeWidth={2.2} />
    </ScalePressable>
  );
}

function RelatedRow({
  item,
  isLast,
  onOpen,
  s,
  styles,
  viewer,
}: {
  item: RelatedRecord;
  isLast: boolean;
  onOpen: (ref: string) => void;
  s: Scale;
  styles: Styles;
  viewer: TransactionViewer;
}) {
  const { t: translate } = useTranslation();
  const line = translate('txn.relatedRow', { amount: formatPaise(item.amount), title: recordTitle(item, viewer) });
  const content = (
    <>
      <View style={styles.relatedCopy}>
        <Text style={styles.relatedTitle}>{line}</Text>
        {item.ref ? <Text style={styles.relatedRef}>{item.ref}</Text> : null}
      </View>
      {item.ref ? <ChevronRightIcon color={palette.muted} size={s(18)} strokeWidth={2.2} /> : null}
    </>
  );
  const style = [styles.relatedRow, !isLast && styles.divider];
  const { ref } = item;
  if (!ref) {
    return (
      <View accessible accessibilityLabel={line} style={style}>
        {content}
      </View>
    );
  }
  return (
    <ScalePressable
      accessibilityLabel={`${line}. ${ref}`}
      accessibilityRole="button"
      onPress={() => onOpen(ref)}
      scaleTo={0.98}
      style={({ pressed }) => [...style, pressed && styles.pressed]}
    >
      {content}
    </ScalePressable>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(24), paddingHorizontal: s(20) },
    stack: { gap: s(12) },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      paddingHorizontal: s(16),
    },
    hero: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(6),
      paddingHorizontal: s(16),
      paddingVertical: s(20),
    },
    heroSkeleton: { alignItems: 'center', paddingVertical: s(20) },
    heroLabel: { color: palette.text, ...fonts.semiBold, fontSize: s.font(16), textAlign: 'center' },
    heroAmount: { ...fonts.extraBold, fontSize: s.font(36), lineHeight: s.line(44) },
    heroWhen: { color: palette.muted, ...fonts.regular, fontSize: s.font(13) },
    // The same pill as Payments and Withdrawals.
    status: {
      borderRadius: radius.pill,
      ...fonts.bold,
      fontSize: s.font(13),
      overflow: 'hidden',
      paddingHorizontal: s(10),
      paddingVertical: s(3),
    },
    statusPaid: { backgroundColor: palette.accentSoft, color: palette.accent },
    statusWaiting: { backgroundColor: palette.goldSoft, color: palette.onGold },
    statusFailed: { backgroundColor: palette.dangerSoft, color: palette.danger },
    idRow: { alignItems: 'center', flexDirection: 'row', gap: s(12), paddingVertical: s(12) },
    idCopy: { flex: 1, gap: s(2) },
    idValue: { color: palette.text, ...fonts.bold, fontSize: s.font(17), letterSpacing: 0.8 },
    copyButton: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: radius.pill,
      flexDirection: 'row',
      gap: s(6),
      minHeight: s(36),
      paddingHorizontal: s(14),
    },
    copyText: { color: palette.accent, ...fonts.bold, fontSize: s.font(14) },
    pressed: { opacity: 0.7 },
    sectionLabel: { marginBottom: s(6), marginTop: s(4) },
    detailRow: { gap: s(2), paddingVertical: s(12) },
    divider: { borderBottomColor: palette.border, borderBottomWidth: 1 },
    rowLabel: { color: palette.muted, ...fonts.regular, fontSize: s.font(13) },
    rowValue: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15) },
    movedRow: { alignItems: 'center', flexDirection: 'row', gap: s(10), paddingVertical: s(12) },
    dot: { backgroundColor: palette.accent, borderRadius: s(4), height: s(8), width: s(8) },
    movedText: { color: palette.text, flex: 1, ...fonts.medium, fontSize: s.font(15), lineHeight: s.line(21) },
    relatedRow: { alignItems: 'center', flexDirection: 'row', gap: s(10), paddingVertical: s(12) },
    relatedCopy: { flex: 1, gap: s(2) },
    relatedTitle: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15) },
    relatedRef: { color: palette.muted, ...fonts.medium, fontSize: s.font(13), letterSpacing: 0.5 },
    actions: { gap: s(10), marginTop: s(8) },
    // Quiet, so it never looks like the main action: red text on a light red pill.
    reportButton: {
      alignItems: 'center',
      alignSelf: 'center',
      backgroundColor: palette.dangerSoft,
      borderRadius: radius.pill,
      flexDirection: 'row',
      gap: s(8),
      justifyContent: 'center',
      minHeight: s(44),
      paddingHorizontal: s(18),
    },
    reportText: { color: palette.danger, ...fonts.bold, fontSize: s.font(15) },
    message: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(22),
      paddingTop: s(24),
      textAlign: 'center',
    },
    errorState: { gap: s(12), paddingTop: s(8) },
  });
}
