import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage, parseApiError } from '../api/errors';
import {
  fetchBank,
  fetchWithdrawals,
  MIN_WITHDRAWAL,
  withdraw,
  type BankDetails,
  type Withdrawal,
  type WithdrawalList,
} from '../api/withdrawals';
import { FadeIn, motion, ScalePressable } from '../animations/motion';
import { useSuccess } from '../animations/Success';
import { FormInput } from '../components/FormInput';
import { kycNeededPopup } from '../components/KycBanner';
import { usePopup } from '../components/Popup';
import { FormMessage } from '../components/FormMessage';
import { BankIcon, CheckIcon, ChevronRightIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenHeader } from '../components/ScreenHeader';
import { SectionLabel } from '../components/SectionLabel';
import { Bone, Skeleton } from '../components/Skeleton';
import type { RootStackParamList } from '../navigation';
import { fonts, palette, radius, sizes } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatIstDateTime } from '../utils/datetime';
import { uuidV4 } from '../utils/id';
import { formatPaise, parseRupeesToPaise, sanitizeRupeeInput } from '../utils/money';

type Props = NativeStackScreenProps<RootStackParamList, 'Withdraw'>;

/** Rupees as the amount field shows them: "500", or "500.50" with paise. */
function rupeeText(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

/**
 * Withdraw the Kaapy balance (money customers paid online or from their
 * Kaapy wallet) to the shop's bank account. Kaapy pays within 24 hours; its
 * 1% interest share the shop holds is deducted. Past withdrawals below.
 */
export function WithdrawScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { celebrate } = useSuccess();
  const { showPopup } = usePopup();
  const [list, setList] = useState<WithdrawalList | null>(null);
  const [bank, setBank] = useState<BankDetails | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [amountText, setAmountText] = useState('');
  const [amountError, setAmountError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [done, setDone] = useState<Withdrawal | null>(null);
  // One id per withdrawal attempt: a retry after a lost answer can't withdraw twice.
  const requestId = useRef(uuidV4());

  const load = useCallback(async () => {
    try {
      const [withdrawals, details] = await Promise.all([fetchWithdrawals(), fetchBank()]);
      setList(withdrawals);
      setBank(details);
      // The full balance by default.
      setAmountText((current) => current || (withdrawals.balance > 0 ? rupeeText(withdrawals.balance) : ''));
      setLoadError(null);
    } catch (failure) {
      setLoadError(friendlyErrorMessage(failure, 'withdraw.loadFailed'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Back from Bank account (or anywhere): fresh balance and bank details.
  useEffect(() => {
    let firstFocus = true;
    return navigation.addListener('focus', () => {
      if (firstFocus) {
        firstFocus = false;
        return;
      }
      load();
    });
  }, [load, navigation]);

  async function refresh() {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }

  const amount = parseRupeesToPaise(amountText);
  const fees = list && amount !== null ? Math.min(list.feesOwed, amount) : 0;
  const net = amount !== null ? amount - fees : 0;

  function changeAmount(text: string) {
    setAmountText(sanitizeRupeeInput(text));
    setAmountError(undefined);
    setError(null);
    requestId.current = uuidV4();
  }

  function openBank() {
    navigation.navigate('BankAccount', { fromWithdraw: true });
  }

  async function submit() {
    if (!list || !bank || isSending) return;
    if (amount === null || amount < MIN_WITHDRAWAL) {
      setAmountError(t('withdraw.tooSmall', { amount: formatPaise(MIN_WITHDRAWAL) }));
      return;
    }
    if (amount > list.balance) {
      setAmountError(t('withdraw.tooMuch', { amount: formatPaise(list.balance) }));
      return;
    }
    setIsSending(true);
    setError(null);
    try {
      const result = await withdraw(amount, requestId.current);
      requestId.current = uuidV4();
      setDone(result);
      celebrate({ amount: formatPaise(result.netAmount), title: t('success.withdrawDone'), tone: 'good' });
      setAmountText('');
      load();
    } catch (failure) {
      const { code } = parseApiError(failure);
      if (code === 'bank_details_required' || code === 'insufficient_balance' || code === 'kyc_required') {
        requestId.current = uuidV4();
        load();
      }
      if (code === 'kyc_required') {
        showPopup(kycNeededPopup(t('kyc.requiredShop'), () => navigation.navigate('Kyc')));
      }
      setError(friendlyErrorMessage(failure, 'withdraw.failed'));
    } finally {
      setIsSending(false);
    }
  }

  if (done) {
    return (
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <FadeIn delay={motion.stagger * 4} from="scale">
            <View style={styles.doneIcon}>
              <CheckIcon color={palette.teal} size={s(32)} strokeWidth={2.6} />
            </View>
          </FadeIn>
          <FadeIn delay={motion.stagger * 5}>
            <Text accessibilityRole="header" style={styles.title}>
              {t('withdraw.doneTitle')}
            </Text>
            <Text style={styles.paragraph}>
              {t('withdraw.doneBody', {
                amount: formatPaise(done.netAmount),
                bank: done.bank.bankName,
                last4: done.bank.accountNumberLast4,
              })}
            </Text>
            <Text style={styles.arrives}>{t('withdraw.arrives')}</Text>
          </FadeIn>
          <View style={styles.spacer} />
          <FadeIn delay={motion.stagger * 7} distance={20}>
            <PrimaryButton label={t('withdraw.done')} onPress={() => setDone(null)} />
          </FadeIn>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const header = <ScreenHeader onBack={navigation.goBack} title={t('withdraw.title')} />;

  if (!list) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View style={styles.content}>
          {header}
          {loadError ? (
            <View style={styles.errorState}>
              <Text style={styles.paragraph}>{loadError}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={refresh} />
            </View>
          ) : (
            // The green balance card, amount field, bank line, Withdraw button and past withdrawals.
            <Skeleton label={t('common.loading')}>
              <View style={[styles.hero, styles.heroSkeleton]}>
                <Bone height={14} onAccent width="40%" />
                <Bone height={38} onAccent width="55%" />
              </View>
              <View style={styles.field}>
                <Bone height={sizes.inputHeight} round={radius.input} />
              </View>
              <Bone height={44} round={radius.card} style={styles.bankLineSkeleton} />
              <Bone style={styles.arrivesSkeleton} width="60%" />
              <Bone height={sizes.buttonHeight} round={radius.button} style={styles.cta} />
              <Bone style={styles.sectionLabel} width="30%" />
              {[0, 1].map((index) => (
                <View key={index} style={[styles.historyRow, index === 0 && styles.divider]}>
                  <View style={styles.historyCopy}>
                    <Bone height={15} width="55%" />
                    <Bone width="70%" />
                    <Bone height={18} round={9} width={s(64)} />
                  </View>
                  <Bone height={15} width={s(70)} />
                </View>
              ))}
            </Skeleton>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const canWithdraw = list.balance >= MIN_WITHDRAWAL;

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={refresh} refreshing={isRefreshing} tintColor={palette.accent} />
        }
      >
        {header}

        {/* Design .hero: the Kaapy balance, pending and fees as pills. */}
        <FadeIn accessible from="scale" style={styles.hero}>
          <Text style={styles.heroLabel}>{t('withdraw.canWithdraw')}</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={styles.heroAmount}>
            {formatPaise(list.available)}
          </Text>
          {list.balance < 0 ? (
            <Text style={styles.heroNote}>{t('withdraw.owesKaapy', { amount: formatPaise(-list.balance) })}</Text>
          ) : null}
          {list.pendingTotal > 0 ? (
            <View style={styles.pill}>
              <Text style={styles.pillText}>{t('withdraw.pending', { amount: formatPaise(list.pendingTotal) })}</Text>
            </View>
          ) : null}
          {list.feesOwed > 0 ? (
            <Text style={styles.heroNote}>{t('withdraw.fees', { amount: formatPaise(list.feesOwed) })}</Text>
          ) : null}
        </FadeIn>

        {!bank ? (
          <FadeIn delay={motion.stagger} distance={12}>
            <View style={styles.needsBank}>
              <View style={styles.bankIcon}>
                <BankIcon color={palette.accent} size={s(20)} />
              </View>
              <Text style={styles.needsBankTitle}>{t('withdraw.needsBankTitle')}</Text>
              <Text style={styles.paragraph}>{t('withdraw.needsBankText')}</Text>
              <PrimaryButton label={t('withdraw.addBank')} onPress={openBank} />
            </View>
          </FadeIn>
        ) : canWithdraw ? (
          <FadeIn delay={motion.stagger} distance={12}>
            <View style={styles.field}>
              <FormInput
                accessibilityLabel={t('withdraw.amountA11y')}
                editable={!isSending}
                error={amountError}
                keyboardType="decimal-pad"
                label={t('withdraw.amount')}
                onChangeText={changeAmount}
                placeholder="0"
                prefix="₹"
                value={amountText}
              />
            </View>

            {/* Design .bk2: amount, fees kept, and what reaches the bank (bold green). */}
            {amount !== null ? (
              <View accessible style={styles.card}>
                <Row label={t('withdraw.rowAmount')} styles={styles} value={formatPaise(amount)} />
                {fees > 0 ? <Row label={t('withdraw.rowFees')} styles={styles} value={`− ${formatPaise(fees)}`} /> : null}
                <Row emphasis label={t('withdraw.youGet')} styles={styles} value={formatPaise(net)} />
              </View>
            ) : null}

            <ScalePressable
              accessibilityHint={t('withdraw.change')}
              accessibilityRole="button"
              onPress={openBank}
              scaleTo={0.98}
              style={({ pressed }) => [styles.bankLine, pressed && styles.pressed]}
            >
              <BankIcon color={palette.accent} size={s(18)} />
              <Text numberOfLines={1} style={styles.bankLineText}>
                {t('withdraw.to', { bank: bank.bankName, last4: bank.accountNumberLast4 })}
              </Text>
              <Text style={styles.bankLineChange}>{t('withdraw.change')}</Text>
              <ChevronRightIcon color={palette.muted} size={s(16)} />
            </ScalePressable>
            <Text style={styles.arrivesSmall}>{t('withdraw.arrives')}</Text>

            {error ? <FormMessage message={error} style={styles.message} /> : null}
            <PrimaryButton
              disabled={isSending}
              label={
                isSending
                  ? t('withdraw.sending')
                  : t('withdraw.cta', { amount: formatPaise(amount ?? 0) })
              }
              onPress={submit}
              style={styles.cta}
            />
          </FadeIn>
        ) : (
          <Text style={styles.paragraph}>{t('withdraw.nothing')}</Text>
        )}

        <SectionLabel style={styles.sectionLabel}>{t('withdraw.history')}</SectionLabel>
        {list.items.length === 0 ? (
          <Text style={styles.empty}>{t('withdraw.empty')}</Text>
        ) : (
          list.items.map((item, index) => (
            <WithdrawalRow
              isLast={index === list.items.length - 1}
              item={item}
              key={item.id}
              onPress={item.ref ? () => navigation.navigate('TransactionDetails', { ref: item.ref! }) : undefined}
              styles={styles}
            />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function WithdrawalRow({
  item,
  isLast,
  onPress,
  styles,
}: {
  item: Withdrawal;
  isLast: boolean;
  /** Opens the withdrawal's details (withdrawals with a transaction ID). */
  onPress?: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation();
  const detail =
    item.status === 'paid'
      ? [
          t('withdraw.paidOn', { time: formatIstDateTime(item.paidAt ?? item.payBy) }),
          item.paymentReference ? t('withdraw.reference', { reference: item.paymentReference }) : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : item.status === 'failed'
        ? item.failureReason
          ? t('withdraw.failedReason', { reason: item.failureReason })
          : null
        : t('withdraw.payBy', { time: formatIstDateTime(item.payBy) });
  const status = t(`withdraw.status.${item.status}`);
  const label = [formatPaise(item.netAmount), status, detail].filter(Boolean).join('. ');
  const content = (
    <>
      <View style={styles.historyCopy}>
        <Text style={styles.historyTitle}>{formatIstDateTime(item.createdAt)}</Text>
        <Text numberOfLines={1} style={styles.historyMeta}>
          {t('withdraw.to', { bank: item.bank.bankName, last4: item.bank.accountNumberLast4 })}
        </Text>
        <View style={styles.statusRow}>
          <Text
            style={[
              styles.status,
              item.status === 'paid' ? styles.statusPaid : item.status === 'failed' ? styles.statusFailed : styles.statusPending,
            ]}
          >
            {status}
          </Text>
        </View>
        {detail ? <Text style={styles.historyMeta}>{detail}</Text> : null}
      </View>
      <View style={styles.historyAmounts}>
        <Text style={[styles.historyAmount, item.status === 'failed' && styles.historyAmountFailed]}>
          {formatPaise(item.netAmount)}
        </Text>
        {item.feesDeducted > 0 ? (
          <Text style={styles.historyMeta}>{t('withdraw.feesKept', { amount: formatPaise(item.feesDeducted) })}</Text>
        ) : null}
      </View>
    </>
  );
  if (onPress) {
    return (
      <ScalePressable
        accessibilityLabel={label}
        accessibilityRole="button"
        onPress={onPress}
        scaleTo={0.98}
        style={({ pressed }) => [styles.historyRow, !isLast && styles.divider, pressed && styles.historyPressed]}
      >
        {content}
      </ScalePressable>
    );
  }
  return (
    <View accessibilityLabel={label} accessible style={[styles.historyRow, !isLast && styles.divider]}>
      {content}
    </View>
  );
}

function Row({
  label,
  value,
  emphasis,
  styles,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={[styles.row, emphasis && styles.rowLast]}>
      <Text style={[styles.rowLabel, emphasis && styles.rowStrong]}>{label}</Text>
      <Text style={[styles.rowValue, emphasis && styles.rowStrong]}>{value}</Text>
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(24), paddingHorizontal: s(20) },
    title: { color: palette.text, ...fonts.bold, fontSize: s.font(20), lineHeight: s.line(26), marginBottom: s(8) },
    paragraph: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(21), marginBottom: s(14) },
    arrives: { color: palette.accent, ...fonts.bold, fontSize: s.font(15), lineHeight: s.line(22) },
    arrivesSmall: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(19), marginBottom: s(12) },
    // Design .hero
    hero: { backgroundColor: palette.accent, borderRadius: radius.hero, marginBottom: s(14), padding: s(18) },
    heroLabel: { color: 'rgba(255,255,255,0.85)', ...fonts.medium, fontSize: s.font(14) },
    heroAmount: { color: palette.onAccent, ...fonts.extraBold, fontSize: s.font(38), marginBottom: s(8), marginTop: s(2) },
    pill: {
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderRadius: radius.pill,
      paddingHorizontal: s(10),
      paddingVertical: s(5),
    },
    pillText: { color: palette.onAccent, ...fonts.medium, fontSize: s.font(13) },
    heroNote: { color: 'rgba(255,255,255,0.85)', ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(19), marginTop: s(8) },
    needsBank: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(6),
      marginBottom: s(16),
      padding: s(14),
    },
    bankIcon: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(20),
      height: s(40),
      justifyContent: 'center',
      width: s(40),
    },
    needsBankTitle: { color: palette.text, ...fonts.bold, fontSize: s.font(17) },
    field: { marginBottom: s(12) },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      marginBottom: s(12),
      paddingHorizontal: s(14),
      paddingVertical: s(4),
    },
    row: {
      alignItems: 'center',
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      justifyContent: 'space-between',
      paddingVertical: s(11),
    },
    rowLast: { borderBottomWidth: 0 },
    rowLabel: { color: palette.text, flex: 1, ...fonts.regular, fontSize: s.font(15) },
    rowValue: { color: palette.text, ...fonts.regular, fontSize: s.font(15) },
    rowStrong: { color: palette.accent, ...fonts.extraBold, fontSize: s.font(17) },
    // Design .cash-like line: where the money goes, tap to change.
    bankLine: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: radius.card,
      flexDirection: 'row',
      gap: s(10),
      marginBottom: s(8),
      paddingHorizontal: s(14),
      paddingVertical: s(12),
    },
    pressed: { opacity: 0.75 },
    bankLineText: { color: palette.text, flex: 1, ...fonts.semiBold, fontSize: s.font(14) },
    bankLineChange: { color: palette.accent, ...fonts.bold, fontSize: s.font(13) },
    message: { marginBottom: s(10) },
    cta: { marginBottom: s(8) },
    sectionLabel: { marginTop: s(16) },
    empty: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), paddingTop: s(12) },
    historyRow: { alignItems: 'flex-start', flexDirection: 'row', gap: s(12), paddingVertical: s(12) },
    divider: { borderBottomColor: palette.border, borderBottomWidth: 1 },
    historyPressed: { opacity: 0.75 },
    historyCopy: { flex: 1, gap: s(2) },
    historyTitle: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15) },
    historyMeta: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(17) },
    statusRow: { flexDirection: 'row', marginVertical: s(2) },
    // Design board .st status pill.
    status: {
      borderRadius: radius.pill,
      ...fonts.bold,
      fontSize: s.font(13),
      overflow: 'hidden',
      paddingHorizontal: s(9),
      paddingVertical: s(3),
    },
    statusPending: { backgroundColor: palette.goldSoft, color: palette.onGold },
    statusPaid: { backgroundColor: palette.accentSoft, color: palette.accent },
    statusFailed: { backgroundColor: palette.dangerSoft, color: palette.danger },
    historyAmounts: { alignItems: 'flex-end', gap: s(2) },
    historyAmount: { color: palette.teal, ...fonts.bold, fontSize: s.font(15) },
    historyAmountFailed: { color: palette.muted, textDecorationLine: 'line-through' },
    spacer: { flex: 1, minHeight: s(12) },
    heroSkeleton: { gap: s(10) },
    bankLineSkeleton: { marginBottom: s(8) },
    arrivesSkeleton: { marginBottom: s(16), marginTop: s(4) },
    errorState: { gap: s(12), paddingTop: s(16) },
    doneIcon: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: palette.tealSoft,
      borderRadius: s(32),
      height: s(64),
      justifyContent: 'center',
      marginBottom: s(16),
      marginTop: s(46),
      width: s(64),
    },
  });
}
