import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ScalePressable } from '../animations/motion';
import {
  isComplaintOpen,
  type Complaint,
  type ComplaintReason,
  type ComplaintRecipient,
  type ComplaintStatus,
} from '../api/complaints';
import type { RecordSource } from '../api/history';
import { t } from '../i18n';
import { fonts, palette, radius, type LedgerEntryType } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatIstDateTime } from '../utils/datetime';
import { recordTitle, type TransactionViewer } from '../utils/entryText';
import { formatPaise } from '../utils/money';
import { ChevronRightIcon } from './icons';

/**
 * Shared bits of the complaint screens: plain words for statuses and reasons,
 * the status pill and a list row.
 */

export function complaintStatusText(status: ComplaintStatus): string {
  return t(`complaint.status.${status}`);
}

export function complaintReasonText(reason: ComplaintReason): string {
  return t(`complaint.reason.${reason}`);
}

/**
 * The reasons that fit a record. Entries: wrong amount, not mine (and, for the
 * customer, a payment that is missing); payments: payment missing first;
 * withdrawals and cash-outs: the money did not reach the bank first.
 */
export function complaintReasonsFor(source: RecordSource, viewer: TransactionViewer): ComplaintReason[] {
  switch (source) {
    case 'entry':
      return viewer === 'customer'
        ? ['wrong_amount', 'not_mine', 'payment_missing', 'other']
        : ['wrong_amount', 'not_mine', 'other'];
    case 'payment':
      return ['payment_missing', 'wrong_amount', 'other'];
    case 'withdrawal':
    case 'cash_out':
      return ['withdrawal_missing', 'wrong_amount', 'other'];
  }
}

/** "Sent to Sharma Store" / "Sent to Kaapy". */
export function recipientText(sentTo: ComplaintRecipient, shopName?: string | null): string {
  if (sentTo === 'kaapy') return t('complaint.sentToKaapy');
  return shopName ? t('complaint.sentToShop', { shop: shopName }) : t('complaint.sentToTheShop');
}

/** Who a complaint row is about, for the viewer: the customer it came from, or where it went. */
export function complaintWho(complaint: Pick<Complaint, 'raisedBy' | 'sentTo' | 'shop' | 'customer'>, viewer: TransactionViewer): string {
  if (viewer === 'shop' && complaint.raisedBy === 'customer') {
    return complaint.customer?.name ? t('complaint.fromCustomer', { name: complaint.customer.name }) : t('complaint.fromACustomer');
  }
  return recipientText(complaint.sentTo, complaint.shop?.name);
}

/** "You gave · ₹500": the record, in the viewer's words. */
export function complaintRecordLine(complaint: Pick<Complaint, 'recordSource' | 'recordSummary'>, viewer: TransactionViewer): string {
  const title = recordTitle(
    { source: complaint.recordSource, type: complaint.recordSummary.type as LedgerEntryType | undefined },
    viewer,
  );
  return t('txn.relatedRow', { amount: formatPaise(complaint.recordSummary.amount), title });
}

/** Open and being checked: gold; solved: green; rejected: red. */
export function StatusPill({ status }: { status: ComplaintStatus }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const tone = status === 'resolved' ? styles.pillSolved : status === 'rejected' ? styles.pillRejected : styles.pillOpen;
  return <Text style={[styles.pill, tone]}>{complaintStatusText(status)}</Text>;
}

/** One complaint in a list: who, the record, the reason and date, and its status. */
export function ComplaintRow({
  complaint,
  viewer,
  isLast,
  onPress,
}: {
  complaint: Complaint;
  viewer: TransactionViewer;
  isLast?: boolean;
  onPress: () => void;
}) {
  const { s } = useScale();
  const styles = createStyles(s);
  useTranslation();
  const who = complaintWho(complaint, viewer);
  const record = complaintRecordLine(complaint, viewer);
  const meta = t('complaint.rowMeta', {
    date: formatIstDateTime(complaint.createdAt),
    reason: complaintReasonText(complaint.reason),
  });
  const status = complaintStatusText(complaint.status);
  return (
    <ScalePressable
      accessibilityLabel={[who, record, meta, status].join('. ')}
      accessibilityRole="button"
      onPress={onPress}
      scaleTo={0.98}
      style={({ pressed }) => [styles.row, !isLast && styles.divider, pressed && styles.pressed]}
    >
      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.who}>
          {who}
        </Text>
        <Text style={styles.record}>{record}</Text>
        <Text style={styles.meta}>{meta}</Text>
        <View style={styles.pillRow}>
          <StatusPill status={complaint.status} />
          {isComplaintOpen(complaint.status) && viewer === 'shop' && complaint.raisedBy === 'customer' ? (
            <Text style={styles.needsReply}>{t('complaint.needsReply')}</Text>
          ) : null}
        </View>
      </View>
      <ChevronRightIcon color={palette.muted} size={s(18)} strokeWidth={2.2} />
    </ScalePressable>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    pill: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      ...fonts.bold,
      fontSize: s.font(13),
      overflow: 'hidden',
      paddingHorizontal: s(10),
      paddingVertical: s(3),
    },
    pillOpen: { backgroundColor: palette.goldSoft, color: palette.onGold },
    pillSolved: { backgroundColor: palette.accentSoft, color: palette.accent },
    pillRejected: { backgroundColor: palette.dangerSoft, color: palette.danger },
    row: { alignItems: 'center', flexDirection: 'row', gap: s(12), paddingVertical: s(14) },
    divider: { borderBottomColor: palette.border, borderBottomWidth: 1 },
    pressed: { opacity: 0.75 },
    copy: { flex: 1, gap: s(3) },
    who: { color: palette.text, ...fonts.bold, fontSize: s.font(16), lineHeight: s.line(22) },
    record: { color: palette.text, ...fonts.medium, fontSize: s.font(14), lineHeight: s.line(20) },
    meta: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(18) },
    pillRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: s(8), marginTop: s(4) },
    needsReply: { color: palette.onGold, ...fonts.semiBold, fontSize: s.font(13) },
  });
}
