import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../api/errors';
import { fetchCustomerCredit, turnOnCredit, type KaapyCredit, type KaapyDebt } from '../customer/api';
import { useCustomerSession } from '../customer/CustomerSession';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatPaise } from '../utils/money';
import { useSuccess } from '../animations/Success';
import { PrimaryButton } from './PrimaryButton';

/**
 * The customer's Kaapy credit:
 * - off: what it is and its terms (2% a month from the 1st), with a button to turn it on;
 * - on: how much udhaar they can still take at any Kaapy shop, out of their limit;
 * - blocked: a shop cashed out their khata, so they owe Kaapy; no udhaar until paid
 *   (with a Pay button when `onPay` is given).
 * Money in the customer's Kaapy wallet adds to what they can spend (`available` includes it).
 */
export function KaapyCreditCard({ credit, onPay }: { credit: KaapyCredit; onPay?: () => void }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { celebrate } = useSuccess();
  const { t } = useTranslation();
  const { markDataChanged } = useCustomerSession();
  const [isTurningOn, setIsTurningOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [debts, setDebts] = useState<{ total: number; items: KaapyDebt[] } | null>(null);

  useEffect(() => {
    if (credit.status !== 'blocked') return;
    let active = true;
    fetchCustomerCredit()
      .then((result) => {
        if (active) setDebts({ items: result.debts, total: result.debtTotal });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [credit.status]);

  function askTurnOn() {
    Alert.alert(t('credit.termsTitle'), t('credit.terms', { limit: formatPaise(credit.limit) }), [
      { style: 'cancel', text: t('common.cancel') },
      { onPress: turnOn, text: t('credit.agree') },
    ]);
  }

  async function turnOn() {
    setIsTurningOn(true);
    setError(null);
    try {
      await turnOnCredit();
      celebrate({ title: t('success.creditOn') });
      markDataChanged();
    } catch (failure) {
      setError(friendlyErrorMessage(failure, 'credit.turnOnFailed'));
    } finally {
      setIsTurningOn(false);
    }
  }

  if (credit.status === 'off') {
    return (
      <View style={styles.offWrap}>
        <View style={styles.offCard}>
          <View style={styles.offRow}>
            <Text style={styles.offLabel}>{t('credit.title')}</Text>
          </View>
          <View style={styles.offRow}>
            <Text style={styles.offHeadline}>{t('credit.offTitle', { limit: formatPaise(credit.limit) })}</Text>
          </View>
          <View style={[styles.offRow, styles.lastRow]}>
            <Text style={styles.offNote}>{t('credit.offNote')}</Text>
          </View>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <PrimaryButton
          disabled={isTurningOn}
          label={isTurningOn ? t('common.loading') : t('credit.turnOn')}
          onPress={askTurnOn}
        />
      </View>
    );
  }

  if (credit.status === 'blocked') {
    return (
      <View style={styles.blockedWrap}>
        <View accessible style={styles.blockedGroup}>
          <View style={[styles.hero, styles.blockedHero]}>
            <Text style={styles.label}>{t('credit.blockedTitle')}</Text>
            {debts ? (
              <Text adjustsFontSizeToFit numberOfLines={1} style={styles.amount}>
                {formatPaise(debts.total)}
              </Text>
            ) : null}
          </View>
          <View style={styles.blockedCard}>
            <Text style={styles.blockedNote}>{t('credit.blockedNote')}</Text>
            {debts?.items.map((debt) => (
              <Text key={debt.id} style={styles.debtRow}>
                {t('credit.debtRow', { amount: formatPaise(debt.outstanding), shop: debt.shopName })}
              </Text>
            ))}
          </View>
        </View>
        {onPay ? <PrimaryButton label={t('credit.pay')} onPress={onPay} style={styles.payButton} /> : null}
      </View>
    );
  }

  const usedShare = credit.limit > 0 ? Math.min(1, credit.used / credit.limit) : 1;
  const wallet = Math.max(0, credit.wallet ?? 0);
  const available = formatPaise(credit.available);
  const limit = formatPaise(credit.limit);
  // With a wallet, the big number is credit left + wallet; the pills show each part.
  const creditLeft = formatPaise(Math.max(0, credit.available - wallet));
  const a11y =
    wallet > 0
      ? t('credit.a11yWallet', { available, credit: creditLeft, limit, wallet: formatPaise(wallet) })
      : t('credit.a11y', { available, limit });
  return (
    <View accessibilityLabel={a11y} accessible style={styles.hero}>
      <Text style={styles.label}>{t('credit.title')}</Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={styles.amount}>
        {available}
      </Text>
      <View style={styles.pills}>
        <View style={styles.pill}>
          <Text style={styles.pillText}>
            {wallet > 0 ? t('credit.creditPart', { available: creditLeft, limit }) : t('credit.ofLimit', { limit })}
          </Text>
        </View>
        {wallet > 0 ? (
          <View style={[styles.pill, styles.walletPill]}>
            <Text style={[styles.pillText, styles.walletPillText]}>
              {t('credit.wallet', { amount: formatPaise(wallet) })}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round((1 - usedShare) * 100)}%` }]} />
      </View>
      <Text style={styles.note}>{credit.available > 0 ? t('credit.note') : t('credit.noneLeft')}</Text>
      <Text style={styles.note}>{t('credit.interestNote')}</Text>
    </View>
  );
}

const ON_HERO_SOFT = 'rgba(255,255,255,0.85)';

function createStyles(s: Scale) {
  return StyleSheet.create({
    // On: the board's green hero.
    hero: {
      backgroundColor: palette.accent,
      borderRadius: radius.hero,
      marginBottom: s(12),
      padding: s(18),
    },
    label: {
      color: ON_HERO_SOFT,
      ...fonts.medium,
      fontSize: s.font(14),
    },
    amount: {
      color: palette.onAccent,
      ...fonts.extraBold,
      fontSize: s.font(38),
      marginBottom: s(8),
      marginTop: s(2),
    },
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: s(6),
    },
    pill: {
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderRadius: radius.pill,
      paddingHorizontal: s(10),
      paddingVertical: s(5),
    },
    pillText: {
      color: palette.onAccent,
      ...fonts.medium,
      fontSize: s.font(12),
    },
    // The wallet in gold: prepaid money, the highlight on the green hero.
    walletPill: {
      backgroundColor: palette.gold,
    },
    walletPillText: {
      color: palette.onGold,
      ...fonts.bold,
    },
    track: {
      backgroundColor: 'rgba(255,255,255,0.18)',
      borderRadius: s(4),
      height: s(8),
      marginBottom: s(4),
      marginTop: s(12),
      overflow: 'hidden',
    },
    fill: {
      backgroundColor: palette.gold,
      borderRadius: s(4),
      height: '100%',
    },
    note: {
      color: ON_HERO_SOFT,
      ...fonts.regular,
      fontSize: s.font(13),
      lineHeight: s.line(19),
      marginTop: s(4),
    },
    // Off: the terms as key-value style rows, then the green button.
    offWrap: {
      gap: s(10),
      marginBottom: s(12),
    },
    offCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      paddingHorizontal: s(14),
      paddingVertical: s(4),
    },
    offRow: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      paddingVertical: s(11),
    },
    lastRow: {
      borderBottomWidth: 0,
    },
    offLabel: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(14),
    },
    offHeadline: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(17),
      lineHeight: s.line(23),
    },
    offNote: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
    },
    error: {
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
    },
    // Blocked: a hero in the owed colour, then a card with the why and each shop.
    blockedWrap: {
      gap: s(10),
      marginBottom: s(12),
    },
    blockedGroup: {
      gap: s(10),
    },
    blockedHero: {
      backgroundColor: palette.due,
      marginBottom: 0,
    },
    blockedCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      padding: s(14),
    },
    blockedNote: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
    },
    debtRow: {
      borderTopColor: palette.border,
      borderTopWidth: 1,
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
      marginTop: s(10),
      paddingTop: s(10),
    },
    payButton: {
      marginTop: s(2),
    },
  });
}
