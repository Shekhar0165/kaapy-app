import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { FadeIn, motion, ScalePressable } from '../animations/motion';
import {
  answerShopComplaint,
  COMPLAINT_TEXT_MAX,
  emitComplaintsChanged,
  existingComplaintRef,
  fetchShopComplaint,
  isComplaintOpen,
  type Complaint,
  type ComplaintReply,
} from '../api/complaints';
import { friendlyErrorMessage, parseApiError } from '../api/errors';
import {
  complaintReasonText,
  complaintRecordLine,
  complaintWho,
  StatusPill,
} from '../components/ComplaintParts';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { ChevronRightIcon, CopyIcon } from '../components/icons';
import { usePopup } from '../components/Popup';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenHeader } from '../components/ScreenHeader';
import { SecondaryButton } from '../components/SecondaryButton';
import { SectionLabel } from '../components/SectionLabel';
import { Bone, BoneCard, Skeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { escalateCustomerComplaint, fetchCustomerComplaint, replyToCustomerComplaint } from '../customer/api';
import { useCustomerSession } from '../customer/CustomerSession';
import { t as translate } from '../i18n';
import type { RootStackParamList } from '../navigation';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { copyText } from '../utils/clipboard';
import { formatIstDateTime } from '../utils/datetime';
import type { TransactionViewer } from '../utils/entryText';

/**
 * One complaint: its status and ID, the record it is about, who it went to and
 * why, then the replies as a conversation. The customer can add a reply while
 * it is open and send a complaint to the shop on to Kaapy; the shop answers
 * what customers sent it (reply, mark solved, reject). Complaints to Kaapy are
 * answered by Kaapy's team only.
 */

type Props = NativeStackScreenProps<RootStackParamList, 'ComplaintDetails'> & { viewer: TransactionViewer };

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; complaint: Complaint }
  | { status: 'notFound' }
  | { status: 'error'; message: string };

type ShopAction = 'reply' | 'resolved' | 'rejected';

export function ComplaintDetailsScreen({ navigation, route, viewer }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { showPopup } = usePopup();
  // A complaint push (the shop or Kaapy replied) bumps it, so an open complaint refreshes.
  const { dataVersion } = useCustomerSession();
  const { ref } = route.params;
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<ShopAction | 'send' | 'escalate' | null>(null);

  const fetchOne = useCallback(
    () => (viewer === 'shop' ? fetchShopComplaint(ref) : fetchCustomerComplaint(ref)),
    [ref, viewer],
  );

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      setState({ complaint: await fetchOne(), status: 'ready' });
    } catch (failure) {
      if (parseApiError(failure).status === 404) setState({ status: 'notFound' });
      else setState({ message: friendlyErrorMessage(failure, 'complaint.loadFailed'), status: 'error' });
    }
  }, [fetchOne]);

  /** Fetches again without the skeleton (a push arrived, or it changed elsewhere). */
  const reloadQuietly = useCallback(async () => {
    try {
      const complaint = await fetchOne();
      setState({ complaint, status: 'ready' });
    } catch {
      // Keep what is on screen.
    }
  }, [fetchOne]);

  useEffect(() => {
    load();
  }, [load]);

  const firstVersion = useRef(dataVersion);
  useEffect(() => {
    if (firstVersion.current === dataVersion) return;
    firstVersion.current = dataVersion;
    reloadQuietly();
  }, [dataVersion, reloadQuietly]);

  function openComplaint(next: string) {
    navigation.push('ComplaintDetails', { ref: next });
  }

  function showExisting(existingRef: string) {
    showPopup({
      icon: 'alert',
      message: t('complaint.existsBody'),
      primary: { label: t('complaint.seeIt'), onPress: () => navigation.replace('ComplaintDetails', { ref: existingRef }) },
      secondary: { label: t('common.close') },
      title: t('complaint.existsTitle'),
      tone: 'gold',
    });
  }

  async function handleFailure(failure: unknown) {
    const { code } = parseApiError(failure);
    setError(friendlyErrorMessage(failure));
    // Someone closed it meanwhile: show how it ended.
    if (code === 'complaint_closed') await reloadQuietly();
  }

  async function sendCustomerReply(complaint: Complaint) {
    const reply = text.trim();
    if (!reply) {
      setError(t('complaint.needsText'));
      return;
    }
    setError(null);
    setBusy('send');
    try {
      setState({ complaint: await replyToCustomerComplaint(complaint.ref, reply), status: 'ready' });
      setText('');
      showToast(t('complaint.replySent'));
    } catch (failure) {
      await handleFailure(failure);
    } finally {
      setBusy(null);
    }
  }

  async function answer(complaint: Complaint, action: ShopAction) {
    const reply = text.trim();
    setError(null);
    setBusy(action);
    try {
      const updated = await answerShopComplaint(complaint.ref, {
        // A first reply moves an open complaint to "Being checked".
        status: action === 'reply' ? (complaint.status === 'open' ? 'in_review' : undefined) : action,
        text: reply,
      });
      setState({ complaint: updated, status: 'ready' });
      setText('');
      emitComplaintsChanged();
      showToast(
        action === 'resolved' ? t('complaint.solvedToast') : action === 'rejected' ? t('complaint.rejectedToast') : t('complaint.replySent'),
      );
    } catch (failure) {
      await handleFailure(failure);
    } finally {
      setBusy(null);
    }
  }

  /** Every shop answer needs words: the customer reads them. Reject asks first. */
  function shopAction(complaint: Complaint, action: ShopAction) {
    if (!text.trim()) {
      setError(t('complaint.writeReplyFirst'));
      return;
    }
    if (action !== 'rejected') {
      answer(complaint, action);
      return;
    }
    showPopup({
      icon: 'alert',
      message: t('complaint.rejectBody'),
      primary: { label: t('complaint.reject'), onPress: () => answer(complaint, 'rejected') },
      secondary: { label: t('common.cancel') },
      title: t('complaint.rejectTitle'),
      tone: 'danger',
    });
  }

  async function escalate(complaint: Complaint) {
    setError(null);
    setBusy('escalate');
    try {
      const created = await escalateCustomerComplaint(complaint.ref);
      showToast(t('complaint.sentToKaapyToast'));
      navigation.replace('ComplaintDetails', { ref: created.ref });
    } catch (failure) {
      const existing = existingComplaintRef(failure);
      if (existing) showExisting(existing.ref);
      else setError(friendlyErrorMessage(failure));
    } finally {
      setBusy(null);
    }
  }

  function confirmEscalate(complaint: Complaint) {
    showPopup({
      icon: 'shield',
      message: t('complaint.sendToKaapyBody'),
      primary: { label: t('complaint.sendToKaapy'), onPress: () => escalate(complaint) },
      secondary: { label: t('common.cancel') },
      title: t('complaint.sendToKaapyTitle'),
      tone: 'gold',
    });
  }

  let body: ReactNode;
  if (state.status === 'loading') {
    body = (
      <Skeleton label={t('common.loading')} style={styles.stack}>
        <BoneCard>
          <Bone height={18} round={9} width={s(70)} />
          <Bone height={16} width="55%" />
        </BoneCard>
        <BoneCard>
          <Bone width="40%" />
          <Bone height={16} width="65%" />
          <Bone width="50%" />
        </BoneCard>
        <Bone height={44} round={14} width="70%" />
        <Bone height={44} round={14} style={styles.boneRight} width="60%" />
      </Skeleton>
    );
  } else if (state.status === 'notFound') {
    body = <Text style={styles.message}>{t('complaint.notFound')}</Text>;
  } else if (state.status === 'error') {
    body = (
      <View style={styles.stack}>
        <Text style={styles.message}>{state.message}</Text>
        <PrimaryButton label={t('common.tryAgain')} onPress={load} />
      </View>
    );
  } else {
    const { complaint } = state;
    const open = isComplaintOpen(complaint.status);
    const isReceived = viewer === 'shop' && complaint.raisedBy === 'customer';
    const canEscalate = viewer === 'customer' && complaint.sentTo === 'shop' && !complaint.escalatedTo;
    const replyBox = (label: string) => (
      <FormInput
        hint={t('complaint.counter', { count: text.length, max: COMPLAINT_TEXT_MAX })}
        label={label}
        maxLength={COMPLAINT_TEXT_MAX}
        multiline
        onChangeText={(value) => {
          setText(value);
          setError(null);
        }}
        placeholder={t('complaint.replyPlaceholder')}
        style={styles.multiline}
        textAlignVertical="top"
        value={text}
      />
    );

    let actions: ReactNode = null;
    if (!open) {
      actions = <Text style={styles.note}>{t('complaint.closed')}</Text>;
    } else if (viewer === 'customer') {
      actions = (
        <View style={styles.actions}>
          {replyBox(t('complaint.addReply'))}
          {error ? <FormMessage message={error} /> : null}
          <PrimaryButton
            disabled={busy !== null}
            label={busy === 'send' ? t('complaint.sending') : t('complaint.sendReply')}
            onPress={() => sendCustomerReply(complaint)}
          />
        </View>
      );
    } else if (isReceived) {
      actions = (
        <View style={styles.actions}>
          {replyBox(t('complaint.yourReply'))}
          {error ? <FormMessage message={error} /> : null}
          <PrimaryButton
            disabled={busy !== null}
            label={busy === 'reply' ? t('complaint.sending') : t('complaint.reply')}
            onPress={() => shopAction(complaint, 'reply')}
          />
          <View style={styles.actionRow}>
            <SecondaryButton
              disabled={busy !== null}
              fontSize={16}
              label={t('complaint.markSolved')}
              onPress={() => shopAction(complaint, 'resolved')}
              style={styles.half}
            />
            <SecondaryButton
              disabled={busy !== null}
              fontSize={16}
              label={t('complaint.reject')}
              onPress={() => shopAction(complaint, 'rejected')}
              style={styles.half}
            />
          </View>
        </View>
      );
    } else {
      // The shop's own complaint to Kaapy: only Kaapy's team answers it.
      actions = <Text style={styles.note}>{t('complaint.kaapyWillReply')}</Text>;
    }

    body = (
      <ComplaintView
        canEscalate={canEscalate}
        complaint={complaint}
        escalateButton={
          canEscalate ? (
            <View style={styles.actions}>
              {!open && error ? <FormMessage message={error} /> : null}
              <SecondaryButton
                disabled={busy !== null}
                label={busy === 'escalate' ? t('complaint.sending') : t('complaint.sendToKaapy')}
                onPress={() => confirmEscalate(complaint)}
              />
            </View>
          ) : null
        }
        onCopied={() => {
          copyText(complaint.ref);
          showToast(t('complaint.copied'));
        }}
        onOpenComplaint={openComplaint}
        onOpenRecord={() => navigation.push('TransactionDetails', { ref: complaint.recordRef })}
        s={s}
        styles={styles}
        viewer={viewer}
      >
        {actions}
      </ComplaintView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ScreenHeader onBack={navigation.goBack} title={t('complaint.detailsTitle')} />
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

type Styles = ReturnType<typeof createStyles>;

function ComplaintView({
  complaint,
  viewer,
  canEscalate,
  escalateButton,
  children,
  onCopied,
  onOpenComplaint,
  onOpenRecord,
  s,
  styles,
}: {
  complaint: Complaint;
  viewer: TransactionViewer;
  canEscalate: boolean;
  escalateButton: ReactNode;
  children: ReactNode;
  onCopied: () => void;
  onOpenComplaint: (ref: string) => void;
  onOpenRecord: () => void;
  s: Scale;
  styles: Styles;
}) {
  const { t } = useTranslation();
  const record = complaintRecordLine(complaint, viewer);
  const isReceived = viewer === 'shop' && complaint.raisedBy === 'customer';

  const rows: { label: string; value: string }[] = [];
  if (isReceived) rows.push({ label: t('complaint.from'), value: complaintWho(complaint, viewer) });
  rows.push({ label: t('complaint.sentTo'), value: sentToName(complaint, viewer) });
  rows.push({ label: t('complaint.problem'), value: complaintReasonText(complaint.reason) });
  if (complaint.message) rows.push({ label: t('complaint.message'), value: complaint.message });

  const replies = [...complaint.replies].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <View style={styles.stack}>
      <FadeIn from="scale">
        <View style={[styles.card, styles.idRow]}>
          <View style={styles.idCopy}>
            <StatusPill status={complaint.status} />
            <Text style={styles.rowLabel}>{t('complaint.id')}</Text>
            <Text selectable style={styles.idValue}>
              {complaint.ref}
            </Text>
          </View>
          <ScalePressable
            accessibilityLabel={t('complaint.copyA11y', { ref: complaint.ref })}
            accessibilityRole="button"
            hitSlop={8}
            onPress={onCopied}
            style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
          >
            <CopyIcon color={palette.accent} size={s(16)} strokeWidth={2.2} />
            <Text style={styles.copyText}>{t('txn.copy')}</Text>
          </ScalePressable>
        </View>
      </FadeIn>

      {complaint.escalatedFrom ? (
        <LinkRow
          label={t('complaint.escalatedFrom', { ref: complaint.escalatedFrom })}
          onPress={() => onOpenComplaint(complaint.escalatedFrom!)}
          s={s}
          styles={styles}
        />
      ) : null}

      <FadeIn delay={motion.stagger} distance={10}>
        <SectionLabel style={styles.sectionLabel}>{t('complaint.about')}</SectionLabel>
        <View style={styles.card}>
          <ScalePressable
            accessibilityHint={t('complaint.openRecordHint')}
            accessibilityLabel={`${record}. ${formatIstDateTime(complaint.recordSummary.at)}. ${complaint.recordRef}`}
            accessibilityRole="button"
            onPress={onOpenRecord}
            scaleTo={0.98}
            style={({ pressed }) => [styles.recordRow, styles.divider, pressed && styles.pressed]}
          >
            <View style={styles.recordCopy}>
              <Text style={styles.recordTitle}>{record}</Text>
              <Text style={styles.rowLabel}>{formatIstDateTime(complaint.recordSummary.at)}</Text>
              <Text style={styles.recordRef}>{complaint.recordRef}</Text>
            </View>
            <ChevronRightIcon color={palette.muted} size={s(18)} strokeWidth={2.2} />
          </ScalePressable>
          {rows.map((row, index) => (
            <View
              accessibilityLabel={`${row.label}: ${row.value}`}
              accessible
              key={row.label}
              style={[styles.detailRow, index < rows.length - 1 && styles.divider]}
            >
              <Text style={styles.rowLabel}>{row.label}</Text>
              <Text style={styles.rowValue}>{row.value}</Text>
            </View>
          ))}
        </View>
      </FadeIn>

      <FadeIn delay={motion.stagger * 2} distance={10}>
        <SectionLabel style={styles.sectionLabel}>{t('complaint.conversation')}</SectionLabel>
        <View style={styles.timeline}>
          {replies.length === 0 ? <Text style={styles.noReplies}>{t('complaint.noReplies')}</Text> : null}
          {replies.map((reply, index) => (
            <Bubble complaint={complaint} key={`${reply.at}-${index}`} reply={reply} styles={styles} viewer={viewer} />
          ))}
          {complaint.resolvedAt && (complaint.status === 'resolved' || complaint.status === 'rejected') ? (
            <Text style={[styles.event, complaint.status === 'resolved' ? styles.eventSolved : styles.eventRejected]}>
              {complaint.status === 'resolved'
                ? t('complaint.closedResolved', { time: formatIstDateTime(complaint.resolvedAt) })
                : t('complaint.closedRejected', { time: formatIstDateTime(complaint.resolvedAt) })}
            </Text>
          ) : null}
          {complaint.escalatedTo ? (
            viewer === 'customer' ? (
              <LinkRow
                label={t('complaint.escalatedTo', { ref: complaint.escalatedTo })}
                onPress={() => onOpenComplaint(complaint.escalatedTo!)}
                s={s}
                styles={styles}
              />
            ) : (
              <Text style={[styles.event, styles.eventNeutral]}>{t('complaint.customerSentOn')}</Text>
            )
          ) : null}
        </View>
      </FadeIn>

      {children}
      {canEscalate ? escalateButton : null}
    </View>
  );
}

/** Who checks it: "Kaapy", the shop's name, or "Your shop" (the shop seeing what customers sent it). */
function sentToName(complaint: Complaint, viewer: TransactionViewer): string {
  if (complaint.sentTo === 'kaapy') return translate('complaint.kaapy');
  if (viewer === 'shop') return translate('complaint.yourShop');
  return complaint.shop?.name || translate('txn.shop');
}

function LinkRow({ label, onPress, s, styles }: { label: string; onPress: () => void; s: Scale; styles: Styles }) {
  return (
    <ScalePressable
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      scaleTo={0.98}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
    >
      <Text style={styles.linkText}>{label}</Text>
      <ChevronRightIcon color={palette.accent} size={s(18)} strokeWidth={2.2} />
    </ScalePressable>
  );
}

/** One reply: the viewer's own on the right in green, everyone else's on the left. */
function Bubble({
  complaint,
  reply,
  viewer,
  styles,
}: {
  complaint: Complaint;
  reply: ComplaintReply;
  viewer: TransactionViewer;
  styles: Styles;
}) {
  const { t } = useTranslation();
  const mine = reply.by === viewer;
  let author: string;
  if (mine) author = t('complaint.you');
  else if (reply.by === 'kaapy') author = t('complaint.kaapy');
  else if (reply.by === 'shop') author = complaint.shop?.name || t('txn.shop');
  else author = complaint.customer?.name || t('txn.customer');
  const when = formatIstDateTime(reply.at);
  return (
    <View
      accessibilityLabel={`${author}: ${reply.text}. ${when}`}
      accessible
      style={[styles.bubble, mine ? styles.bubbleMine : reply.by === 'kaapy' ? styles.bubbleKaapy : styles.bubbleTheirs]}
    >
      <Text style={[styles.bubbleAuthor, mine && styles.bubbleAuthorMine]}>{author}</Text>
      <Text style={styles.bubbleText}>{reply.text}</Text>
      <Text style={styles.bubbleTime}>{when}</Text>
    </View>
  );
}

/** The shop's stack. */
export function ShopComplaintDetailsScreen(props: NativeStackScreenProps<RootStackParamList, 'ComplaintDetails'>) {
  return <ComplaintDetailsScreen {...props} viewer="shop" />;
}

/** The customer's stack. */
export function CustomerComplaintDetailsScreen(props: NativeStackScreenProps<RootStackParamList, 'ComplaintDetails'>) {
  return <ComplaintDetailsScreen {...props} viewer="customer" />;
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
    idRow: { alignItems: 'center', flexDirection: 'row', gap: s(12), paddingVertical: s(14) },
    idCopy: { flex: 1, gap: s(4) },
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
    recordRow: { alignItems: 'center', flexDirection: 'row', gap: s(10), paddingVertical: s(12) },
    recordCopy: { flex: 1, gap: s(2) },
    recordTitle: { color: palette.text, ...fonts.bold, fontSize: s.font(16) },
    recordRef: { color: palette.muted, ...fonts.medium, fontSize: s.font(13), letterSpacing: 0.5 },
    detailRow: { gap: s(2), paddingVertical: s(12) },
    divider: { borderBottomColor: palette.border, borderBottomWidth: 1 },
    rowLabel: { color: palette.muted, ...fonts.regular, fontSize: s.font(13) },
    rowValue: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15), lineHeight: s.line(21) },
    timeline: { gap: s(10) },
    noReplies: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), paddingVertical: s(4) },
    bubble: {
      borderRadius: radius.card,
      gap: s(3),
      maxWidth: '86%',
      paddingHorizontal: s(14),
      paddingVertical: s(10),
    },
    bubbleMine: { alignSelf: 'flex-end', backgroundColor: palette.accentSoft, borderBottomRightRadius: s(4) },
    bubbleTheirs: {
      alignSelf: 'flex-start',
      backgroundColor: palette.surface,
      borderBottomLeftRadius: s(4),
      borderColor: palette.border,
      borderWidth: 1,
    },
    bubbleKaapy: { alignSelf: 'flex-start', backgroundColor: palette.goldSoft, borderBottomLeftRadius: s(4) },
    bubbleAuthor: { color: palette.text, ...fonts.bold, fontSize: s.font(13) },
    bubbleAuthorMine: { color: palette.accent },
    bubbleText: { color: palette.text, ...fonts.regular, fontSize: s.font(15), lineHeight: s.line(21) },
    bubbleTime: { color: palette.muted, ...fonts.regular, fontSize: s.font(13) },
    event: {
      alignSelf: 'center',
      borderRadius: radius.pill,
      ...fonts.semiBold,
      fontSize: s.font(13),
      overflow: 'hidden',
      paddingHorizontal: s(12),
      paddingVertical: s(5),
      textAlign: 'center',
    },
    eventSolved: { backgroundColor: palette.accentSoft, color: palette.accent },
    eventRejected: { backgroundColor: palette.dangerSoft, color: palette.danger },
    eventNeutral: { backgroundColor: palette.goldSoft, color: palette.onGold },
    link: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: radius.card,
      flexDirection: 'row',
      gap: s(10),
      minHeight: s(48),
      paddingHorizontal: s(14),
      paddingVertical: s(10),
    },
    linkText: { color: palette.accent, flex: 1, ...fonts.bold, fontSize: s.font(15), lineHeight: s.line(21) },
    actions: { gap: s(10), marginTop: s(8) },
    actionRow: { flexDirection: 'row', gap: s(10) },
    half: { flex: 1 },
    multiline: { minHeight: s(80) },
    note: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      color: palette.muted,
      ...fonts.semiBold,
      fontSize: s.font(15),
      lineHeight: s.line(21),
      marginTop: s(8),
      overflow: 'hidden',
      paddingHorizontal: s(16),
      paddingVertical: s(14),
      textAlign: 'center',
    },
    message: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(22),
      paddingTop: s(24),
      textAlign: 'center',
    },
    boneRight: { alignSelf: 'flex-end' },
  });
}
