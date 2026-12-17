import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../../api/errors';
import { FadeIn, motion } from '../../animations/motion';
import { useSuccess } from '../../animations/Success';
import { AmountCard } from '../../components/AmountCard';
import { Chips } from '../../components/Chips';
import { FormInput } from '../../components/FormInput';
import { FormMessage } from '../../components/FormMessage';
import { CheckIcon, ClockIcon } from '../../components/icons';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SectionLabel } from '../../components/SectionLabel';
import { Bone, BoneCard, Skeleton } from '../../components/Skeleton';
import {
  createPaymentOrder,
  fetchPayments,
  fetchPaymentSummary,
  verifyPayment,
  type Payment,
  type PaymentSummary,
} from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import type { RootStackParamList } from '../../navigation';
import { CheckoutError, openCheckout } from '../../payments/razorpay';
import { fonts, palette, radius } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { formatPaise, parseRupeesToPaise, sanitizeRupeeInput } from '../../utils/money';
import { PaymentRow } from './CustomerPaymentsScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerPay'>;

/** paid: verified, with its split; pending: Checkout succeeded but /verify did not answer (the webhook applies it). */
type Outcome = { kind: 'paid'; payment: Payment } | { kind: 'pending'; amount: number };

/** Quick amounts (paise) after "Pay full due". */
const QUICK_AMOUNTS = [10000, 20000, 50000];
/** Recent payments shown under the form; the rest are on the Payments screen. */
const RECENT_COUNT = 3;

/** Rupees as the amount field shows them: "500", or "500.50" with paise. */
function rupeeText(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

/**
 * Pay Kaapy online (Razorpay). Any amount: Kaapy clears what the customer owes
 * Kaapy, then their shops oldest first; the rest goes to their Kaapy wallet.
 */
export function CustomerPayScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { celebrate } = useSuccess();
  const { markDataChanged } = useCustomerSession();
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [amountText, setAmountText] = useState('');
  const [amountError, setAmountError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [isPaying, setIsPaying] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [next, history] = await Promise.all([fetchPaymentSummary(), fetchPayments().catch(() => null)]);
      setSummary(next);
      if (history) setPayments(history);
      setAmountText((current) => current || (next.due.total > 0 ? rupeeText(next.due.total) : ''));
    } catch (failure) {
      setLoadError(friendlyErrorMessage(failure, 'pay.loadFailed'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const amount = parseRupeesToPaise(amountText);

  function changeAmount(text: string) {
    setAmountText(sanitizeRupeeInput(text));
    setAmountError(undefined);
    setError(null);
  }

  async function pay() {
    if (!summary?.enabled || isPaying) return;
    if (amount === null) {
      setAmountError(t('pay.enterAmount'));
      return;
    }
    if (amount < summary.minAmount) {
      setAmountError(t('pay.minAmount', { amount: formatPaise(summary.minAmount) }));
      return;
    }
    if (amount > summary.maxAmount) {
      setAmountError(t('pay.maxAmount', { amount: formatPaise(summary.maxAmount) }));
      return;
    }
    setIsPaying(true);
    setError(null);
    try {
      const order = await createPaymentOrder(amount).catch((failure) => {
        throw new StepError(friendlyErrorMessage(failure, 'pay.orderFailed'));
      });
      const checkout = await openCheckout(order).catch((failure) => {
        // Closing Checkout is not an error: stay on the form, quietly.
        if (failure instanceof CheckoutError && failure.reason === 'cancelled') throw new StepError(null);
        throw new StepError(t('pay.failed'));
      });
      try {
        const payment = await verifyPayment(checkout);
        setOutcome({ kind: 'paid', payment });
        celebrate({ amount: formatPaise(payment.amount), title: t('success.paymentDone'), tone: 'good' });
      } catch {
        // The money was taken: the server's Razorpay webhook applies it shortly.
        setOutcome({ amount: order.amount, kind: 'pending' });
      }
      markDataChanged();
    } catch (failure) {
      setError(failure instanceof StepError ? failure.userMessage : t('pay.failed'));
    } finally {
      setIsPaying(false);
    }
  }

  if (outcome) {
    return (
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <FadeIn delay={motion.stagger * 4} from="scale">
            <View style={[styles.doneIcon, outcome.kind === 'pending' && styles.pendingIcon]}>
              {outcome.kind === 'paid' ? (
                <CheckIcon color={palette.teal} size={s(32)} strokeWidth={2.6} />
              ) : (
                <ClockIcon color={palette.onGold} size={s(30)} strokeWidth={2.4} />
              )}
            </View>
          </FadeIn>
          <FadeIn delay={motion.stagger * 5}>
            {outcome.kind === 'paid' ? (
              <>
                <Text accessibilityRole="header" style={styles.title}>
                  {t('pay.doneTitle')}
                </Text>
                <Text style={styles.paragraph}>{t('pay.doneBody', { amount: formatPaise(outcome.payment.amount) })}</Text>
                <SplitCard payment={outcome.payment} styles={styles} />
              </>
            ) : (
              <>
                <Text accessibilityRole="header" style={styles.title}>
                  {t('pay.pendingTitle')}
                </Text>
                <Text style={styles.paragraph}>{t('pay.pendingBody', { amount: formatPaise(outcome.amount) })}</Text>
              </>
            )}
          </FadeIn>
          <View style={styles.spacer} />
          <FadeIn delay={motion.stagger * 7} distance={20}>
            <PrimaryButton label={t('pay.done')} onPress={navigation.goBack} />
          </FadeIn>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const header = <ScreenHeader onBack={navigation.goBack} title={t('pay.title')} />;

  if (!summary) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View style={styles.content}>
          {header}
          {loadError ? (
            <View style={styles.errorState}>
              <Text style={styles.paragraph}>{loadError}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={load} />
            </View>
          ) : (
            <Skeleton label={t('common.loading')} style={styles.skeleton}>
              {/* What they owe, each part, the amount field and chips, then the pay button. */}
              <BoneCard style={styles.skeletonHero}>
                <Bone width="35%" />
                <Bone height={38} width="55%" />
                <Bone height={24} round={12} width="35%" />
              </BoneCard>
              <Bone height={11} style={styles.sectionLabel} width="30%" />
              <View style={styles.card}>
                {[0, 1].map((index) => (
                  <View key={index} style={[styles.row, index === 1 && styles.rowLast]}>
                    <View style={styles.skeletonRowCopy}>
                      <Bone width="55%" />
                    </View>
                    <Bone width={s(60)} />
                  </View>
                ))}
              </View>
              <View style={styles.skeletonParagraph}>
                <Bone height={13} />
                <Bone height={13} width="70%" />
              </View>
              <Bone height={58} round={radius.input} style={styles.field} />
              <View style={styles.skeletonChips}>
                <Bone height={32} round={16} width={s(84)} />
                <Bone height={32} round={16} width={s(64)} />
                <Bone height={32} round={16} width={s(64)} />
                <Bone height={32} round={16} width={s(64)} />
              </View>
              <View style={styles.spacer} />
              <Bone height={54} round={radius.button} style={styles.payButton} />
            </Skeleton>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const { due, enabled } = summary;
  const chipValues = [...(due.total > 0 ? [due.total] : []), ...QUICK_AMOUNTS];
  const chipLabels = [
    ...(due.total > 0 ? [t('pay.payFull')] : []),
    ...QUICK_AMOUNTS.map((value) => formatPaise(value)),
  ];
  const recent = payments?.slice(0, RECENT_COUNT) ?? [];

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {header}

        {/* What is owed in total, the wallet in gold. */}
        <FadeIn from="scale">
          <AmountCard
            amount={formatPaise(due.total)}
            label={t('pay.totalDue')}
            tone={due.total > 0 ? 'due' : 'good'}
          >
            {summary.wallet > 0 ? (
              <View style={styles.walletPill}>
                <Text style={styles.walletPillText}>{t('pay.wallet', { amount: formatPaise(summary.wallet) })}</Text>
              </View>
            ) : null}
          </AmountCard>
        </FadeIn>

        {enabled ? null : (
          <View accessible style={styles.notice}>
            <Text style={styles.noticeTitle}>{t('pay.unavailable')}</Text>
            <Text style={styles.noticeText}>{t('pay.unavailableNote')}</Text>
          </View>
        )}

        <FadeIn delay={motion.stagger} distance={12}>
          <SectionLabel style={styles.sectionLabel}>{t('pay.dueTitle')}</SectionLabel>
          {due.total > 0 ? (
            <View style={styles.card}>
              {due.kaapyDebt > 0 ? (
                <DueRow
                  amount={due.kaapyDebt}
                  isLast={due.shops.length === 0}
                  label={t('pay.kaapyDebt')}
                  note={t('pay.kaapyDebtNote')}
                  styles={styles}
                />
              ) : null}
              {due.shops.map((shop, index) => (
                <DueRow
                  amount={shop.balance}
                  isLast={index === due.shops.length - 1}
                  key={shop.khataId}
                  label={shop.shopName}
                  styles={styles}
                />
              ))}
            </View>
          ) : (
            <Text style={styles.paragraph}>{t('pay.nothingDue')}</Text>
          )}
          <Text style={styles.paragraph}>{t('pay.howItWorks')}</Text>
        </FadeIn>

        <FadeIn delay={motion.stagger * 2} distance={12}>
          <View style={styles.field}>
            <FormInput
              accessibilityLabel={t('pay.amountA11y')}
              editable={enabled && !isPaying}
              error={amountError}
              keyboardType="decimal-pad"
              label={t('pay.amount')}
              onChangeText={changeAmount}
              placeholder="0"
              prefix="₹"
              value={amountText}
            />
          </View>
          {enabled ? (
            <Chips
              labels={chipLabels}
              onSelect={(index) => changeAmount(rupeeText(chipValues[index]))}
              selected={amount === null ? -1 : chipValues.indexOf(amount)}
            />
          ) : null}
        </FadeIn>

        {error ? <FormMessage message={error} style={styles.message} /> : null}
        <View style={styles.spacer} />
        <PrimaryButton
          disabled={!enabled || isPaying}
          label={
            isPaying
              ? t('pay.opening')
              : amount !== null
                ? t('pay.cta', { amount: formatPaise(amount) })
                : t('pay.title')
          }
          onPress={pay}
          style={styles.payButton}
        />

        {recent.length > 0 ? (
          <View style={styles.history}>
            <SectionLabel style={styles.sectionLabel}>{t('pay.recent')}</SectionLabel>
            {recent.map((payment, index) => (
              <PaymentRow
                isLast={index === recent.length - 1}
                key={payment.id}
                onPress={payment.ref ? () => navigation.navigate('TransactionDetails', { ref: payment.ref! }) : undefined}
                payment={payment}
              />
            ))}
            {(payments?.length ?? 0) > RECENT_COUNT ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => navigation.navigate('CustomerPayments')}
                style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
              >
                <Text style={styles.link}>{t('pay.seeAll')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/** A failed step's message for the form; null for a closed Checkout (nothing to show). */
class StepError extends Error {
  constructor(readonly userMessage: string | null) {
    super(userMessage ?? 'cancelled');
  }
}

function DueRow({
  label,
  note,
  amount,
  isLast,
  styles,
}: {
  label: string;
  note?: string;
  amount: number;
  isLast: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View accessible style={[styles.row, isLast && styles.rowLast]}>
      <View style={styles.rowCopy}>
        <Text numberOfLines={1} style={styles.rowLabel}>
          {label}
        </Text>
        {note ? <Text style={styles.rowNote}>{note}</Text> : null}
      </View>
      <Text style={styles.rowDue}>{formatPaise(amount)}</Text>
    </View>
  );
}

/** Where the payment went: Kaapy debt, each shop, the wallet. */
function SplitCard({ payment, styles }: { payment: Payment; styles: ReturnType<typeof createStyles> }) {
  const { t } = useTranslation();
  const split = payment.allocation;
  if (!split) return null;
  const rows = [
    ...(split.kaapyDebt > 0 ? [{ amount: split.kaapyDebt, key: 'kaapy', label: t('pay.splitKaapy') }] : []),
    ...split.shops
      .filter((shop) => shop.amount > 0)
      .map((shop) => ({ amount: shop.amount, key: shop.khataId, label: shop.shopName })),
    ...(split.wallet > 0 ? [{ amount: split.wallet, key: 'wallet', label: t('pay.splitWallet') }] : []),
  ];
  if (rows.length === 0) return null;
  return (
    <View style={styles.card}>
      {rows.map((row, index) => (
        <View accessible key={row.key} style={[styles.row, index === rows.length - 1 && styles.rowLast]}>
          <Text numberOfLines={1} style={[styles.rowLabel, styles.rowCopy]}>
            {row.label}
          </Text>
          <Text style={styles.rowPaid}>{formatPaise(row.amount)}</Text>
        </View>
      ))}
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(16), paddingHorizontal: s(20) },
    title: { color: palette.text, ...fonts.bold, fontSize: s.font(20), lineHeight: s.line(26), marginBottom: s(8) },
    paragraph: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(21), marginBottom: s(14) },
    walletPill: {
      alignSelf: 'flex-start',
      backgroundColor: palette.gold,
      borderRadius: radius.pill,
      marginTop: s(2),
      paddingHorizontal: s(10),
      paddingVertical: s(5),
    },
    walletPillText: { color: palette.onGold, ...fonts.bold, fontSize: s.font(13) },
    notice: {
      backgroundColor: palette.goldSoft,
      borderColor: palette.gold,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(4),
      marginBottom: s(12),
      padding: s(14),
    },
    noticeTitle: { color: palette.onGold, ...fonts.bold, fontSize: s.font(15) },
    noticeText: { color: palette.onGold, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(19) },
    sectionLabel: { marginBottom: s(8) },
    // Design .card with .bk2 rows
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
      paddingVertical: s(11),
    },
    rowLast: { borderBottomWidth: 0 },
    rowCopy: { flex: 1, gap: s(2) },
    rowLabel: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15) },
    rowNote: { color: palette.muted, ...fonts.regular, fontSize: s.font(13) },
    rowDue: { color: palette.due, ...fonts.bold, fontSize: s.font(15) },
    rowPaid: { color: palette.teal, ...fonts.bold, fontSize: s.font(15) },
    field: { marginBottom: s(10) },
    message: { marginTop: s(6) },
    spacer: { flex: 1, minHeight: s(12) },
    payButton: { marginTop: s(4) },
    history: { marginTop: s(24) },
    linkButton: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: s(44), paddingVertical: s(8) },
    link: { color: palette.accent, ...fonts.bold, fontSize: s.font(14), lineHeight: s.line(20) },
    pressed: { opacity: 0.7 },
    skeleton: { flex: 1 },
    skeletonHero: { gap: s(8), marginBottom: s(12) },
    skeletonRowCopy: { flex: 1 },
    skeletonParagraph: { gap: s(8), marginBottom: s(14) },
    skeletonChips: { flexDirection: 'row', gap: s(8) },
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
    pendingIcon: { backgroundColor: palette.goldSoft },
  });
}
