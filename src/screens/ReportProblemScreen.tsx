import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { FadeIn, motion, ScalePressable } from '../animations/motion';
import {
  COMPLAINT_TEXT_MAX,
  createShopComplaint,
  existingComplaintRef,
  type Complaint,
  type ComplaintReason,
  type ComplaintRecipient,
} from '../api/complaints';
import { friendlyErrorMessage, parseApiError } from '../api/errors';
import { fetchShopRecord, type RecordDetails } from '../api/history';
import { Chips } from '../components/Chips';
import { complaintReasonsFor, complaintReasonText } from '../components/ComplaintParts';
import { FormInput } from '../components/FormInput';
import { FormMessage } from '../components/FormMessage';
import { CheckIcon, ShieldCheckIcon, StoreIcon } from '../components/icons';
import { usePopup } from '../components/Popup';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenHeader } from '../components/ScreenHeader';
import { SectionLabel } from '../components/SectionLabel';
import { Bone, BoneCard, Skeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import { createCustomerComplaint, fetchCustomerRecord } from '../customer/api';
import type { RootStackParamList } from '../navigation';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatIstDateTime } from '../utils/datetime';
import { recordTitle, type TransactionViewer } from '../utils/entryText';
import { formatPaise } from '../utils/money';

/**
 * Report a problem with one record. The customer chooses who should check it
 * (the shop, for khata entries, or Kaapy); a shop always sends it to Kaapy.
 * Then what is wrong, and an optional message.
 */

type Props = NativeStackScreenProps<RootStackParamList, 'ReportProblem'> & { viewer: TransactionViewer };

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; record: RecordDetails }
  | { status: 'error'; message: string };

/** Where this viewer can send it now, in the order the cards show. */
function targetsOf(record: RecordDetails, viewer: TransactionViewer): ComplaintRecipient[] {
  const can = record.canComplain;
  if (!can) return [];
  if (viewer === 'shop') return can.kaapy ? ['kaapy'] : [];
  return (['shop', 'kaapy'] as const).filter((target) => can[target]);
}

export function ReportProblemScreen({ navigation, route, viewer }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { showPopup } = usePopup();
  const { ref } = route.params;
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [target, setTarget] = useState<ComplaintRecipient | null>(null);
  const [reason, setReason] = useState<ComplaintReason | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const record = await (viewer === 'shop' ? fetchShopRecord(ref) : fetchCustomerRecord(ref));
      const targets = targetsOf(record, viewer);
      // One place to send it: chosen already.
      setTarget(targets.length === 1 ? targets[0] : null);
      setState({ record, status: 'ready' });
    } catch (failure) {
      setState({ message: friendlyErrorMessage(failure, 'txn.loadFailed'), status: 'error' });
    }
  }, [ref, viewer]);

  useEffect(() => {
    load();
  }, [load]);

  async function send(record: RecordDetails) {
    if (!target) {
      setError(t('complaint.chooseWho'));
      return;
    }
    if (!reason) {
      setError(t('complaint.chooseReason'));
      return;
    }
    setError(null);
    setIsSending(true);
    const text = message.trim() || undefined;
    try {
      let created: Complaint;
      if (viewer === 'shop') {
        created = await createShopComplaint({ message: text, reason, recordRef: record.ref });
      } else {
        created = await createCustomerComplaint({ message: text, reason, recordRef: record.ref, sentTo: target });
      }
      showToast(t('complaint.sent'));
      navigation.replace('ComplaintDetails', { ref: created.ref });
    } catch (failure) {
      const existing = existingComplaintRef(failure);
      if (existing) {
        showPopup({
          icon: 'alert',
          message: t('complaint.existsBody'),
          primary: { label: t('complaint.seeIt'), onPress: () => navigation.replace('ComplaintDetails', { ref: existing.ref }) },
          secondary: { label: t('common.close') },
          title: t('complaint.existsTitle'),
          tone: 'gold',
        });
      } else if (parseApiError(failure).code === 'complaint_limit') {
        setError(t('errors.codes.complaint_limit'));
      } else {
        setError(friendlyErrorMessage(failure));
      }
    } finally {
      setIsSending(false);
    }
  }

  let body: ReactNode;
  if (state.status === 'loading') {
    body = (
      <Skeleton label={t('common.loading')} style={styles.stack}>
        <BoneCard style={styles.summarySkeleton}>
          <Bone width="40%" />
          <Bone height={28} width="45%" />
          <Bone height={10} width="55%" />
        </BoneCard>
        <BoneCard>
          <Bone height={16} width="60%" />
          <Bone width="80%" />
        </BoneCard>
        <BoneCard>
          <Bone height={16} width="50%" />
          <Bone width="70%" />
        </BoneCard>
      </Skeleton>
    );
  } else if (state.status === 'error') {
    body = (
      <View style={styles.stack}>
        <Text style={styles.message}>{state.message}</Text>
        <PrimaryButton label={t('common.tryAgain')} onPress={load} />
      </View>
    );
  } else {
    const { record } = state;
    const targets = targetsOf(record, viewer);
    const reasons = complaintReasonsFor(record.source, viewer);
    const title = recordTitle(record, viewer);
    body = (
      <View style={styles.stack}>
        <FadeIn from="scale">
          <View
            accessibilityLabel={[title, formatPaise(record.amount), formatIstDateTime(record.at), record.ref].join('. ')}
            accessible
            style={styles.summary}
          >
            <Text style={styles.summaryTitle}>{title}</Text>
            <Text style={styles.summaryAmount}>{formatPaise(record.amount)}</Text>
            <Text style={styles.summaryMeta}>{formatIstDateTime(record.at)}</Text>
            <Text style={styles.summaryRef}>{record.ref}</Text>
          </View>
        </FadeIn>

        {targets.length === 0 ? (
          <Text style={styles.message}>{t('complaint.cantReport')}</Text>
        ) : (
          <>
            <FadeIn delay={motion.stagger} distance={10}>
              <SectionLabel style={styles.sectionLabel}>{t('complaint.whoTitle')}</SectionLabel>
              {viewer === 'shop' ? (
                <View style={styles.kaapyNote}>
                  <View style={styles.choiceIcon}>
                    <ShieldCheckIcon color={palette.accent} size={s(22)} />
                  </View>
                  <Text style={styles.kaapyNoteText}>{t('complaint.goesToKaapy')}</Text>
                </View>
              ) : (
                <View style={styles.choices}>
                  {targets.map((option) => (
                    <ChoiceCard
                      description={option === 'shop' ? t('complaint.tellShopHint') : t('complaint.tellKaapyHint')}
                      icon={
                        option === 'shop' ? (
                          <StoreIcon color={palette.accent} size={s(22)} />
                        ) : (
                          <ShieldCheckIcon color={palette.accent} size={s(22)} />
                        )
                      }
                      key={option}
                      onPress={() => {
                        setTarget(option);
                        setError(null);
                      }}
                      s={s}
                      selected={target === option}
                      title={
                        option === 'shop'
                          ? t('complaint.tellShop', { shop: record.shop?.name ?? t('txn.shop') })
                          : t('complaint.tellKaapy')
                      }
                    />
                  ))}
                </View>
              )}
            </FadeIn>

            <FadeIn delay={motion.stagger * 2} distance={10}>
              <SectionLabel style={styles.sectionLabel}>{t('complaint.reasonTitle')}</SectionLabel>
              <Chips
                labels={reasons.map(complaintReasonText)}
                onSelect={(index) => {
                  setReason(reasons[index]);
                  setError(null);
                }}
                selected={reason ? reasons.indexOf(reason) : -1}
              />
            </FadeIn>

            <FadeIn delay={motion.stagger * 3} distance={10}>
              <FormInput
                hint={t('complaint.counter', { count: message.length, max: COMPLAINT_TEXT_MAX })}
                label={t('complaint.messageLabel')}
                maxLength={COMPLAINT_TEXT_MAX}
                multiline
                onChangeText={setMessage}
                placeholder={t('complaint.messagePlaceholder')}
                style={styles.multiline}
                textAlignVertical="top"
                value={message}
              />
            </FadeIn>

            {error ? <FormMessage message={error} /> : null}

            <PrimaryButton
              disabled={isSending}
              label={isSending ? t('complaint.sending') : t('complaint.send')}
              onPress={() => send(record)}
            />
          </>
        )}
      </View>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <ScreenHeader onBack={navigation.goBack} title={t('complaint.reportTitle')} />
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

/** A big card to choose who checks it: icon, title, a muted line, and a tick once chosen. */
function ChoiceCard({
  title,
  description,
  icon,
  selected,
  onPress,
  s,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  selected: boolean;
  onPress: () => void;
  s: Scale;
}) {
  const styles = createStyles(s);
  return (
    <ScalePressable
      accessibilityHint={description}
      accessibilityLabel={title}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      scaleTo={0.98}
      style={({ pressed }) => [styles.choice, selected && styles.choiceOn, pressed && styles.pressed]}
    >
      <View style={styles.choiceIcon}>{icon}</View>
      <View style={styles.choiceCopy}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.choiceDescription}>{description}</Text>
      </View>
      <View style={[styles.tick, selected && styles.tickOn]}>
        {selected ? <CheckIcon color={palette.onAccent} size={s(14)} strokeWidth={3} /> : null}
      </View>
    </ScalePressable>
  );
}

/** The shop's stack. */
export function ShopReportProblemScreen(props: NativeStackScreenProps<RootStackParamList, 'ReportProblem'>) {
  return <ReportProblemScreen {...props} viewer="shop" />;
}

/** The customer's stack. */
export function CustomerReportProblemScreen(props: NativeStackScreenProps<RootStackParamList, 'ReportProblem'>) {
  return <ReportProblemScreen {...props} viewer="customer" />;
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(24), paddingHorizontal: s(20) },
    stack: { gap: s(12) },
    summary: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(4),
      paddingHorizontal: s(16),
      paddingVertical: s(16),
    },
    summarySkeleton: { alignItems: 'center', paddingVertical: s(16) },
    summaryTitle: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15), textAlign: 'center' },
    summaryAmount: { color: palette.text, ...fonts.extraBold, fontSize: s.font(28), lineHeight: s.line(36) },
    summaryMeta: { color: palette.muted, ...fonts.regular, fontSize: s.font(13) },
    summaryRef: { color: palette.muted, ...fonts.semiBold, fontSize: s.font(13), letterSpacing: 0.6 },
    sectionLabel: { marginBottom: s(8), marginTop: s(4) },
    choices: { gap: s(10) },
    choice: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: s(12),
      minHeight: s(76),
      padding: s(14),
    },
    choiceOn: { backgroundColor: palette.accentSoft, borderColor: palette.accent },
    pressed: { opacity: 0.75 },
    choiceIcon: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(22),
      height: s(44),
      justifyContent: 'center',
      width: s(44),
    },
    choiceCopy: { flex: 1, gap: s(2) },
    choiceTitle: { color: palette.text, ...fonts.bold, fontSize: s.font(16), lineHeight: s.line(22) },
    choiceDescription: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(18) },
    tick: {
      alignItems: 'center',
      borderColor: palette.border,
      borderRadius: s(12),
      borderWidth: 2,
      height: s(24),
      justifyContent: 'center',
      width: s(24),
    },
    tickOn: { backgroundColor: palette.accent, borderColor: palette.accent },
    kaapyNote: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      padding: s(14),
    },
    kaapyNoteText: { color: palette.text, flex: 1, ...fonts.medium, fontSize: s.font(15), lineHeight: s.line(21) },
    multiline: { minHeight: s(96) },
    message: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(22),
      paddingTop: s(16),
      textAlign: 'center',
    },
  });
}
