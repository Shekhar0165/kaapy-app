import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage, parseApiError } from '../api/errors';
import { fetchCustomerCredit, turnOnCredit, type KaapyCredit, type KaapyDebt } from '../customer/api';
import { useCustomerSession } from '../customer/CustomerSession';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatPaise } from '../utils/money';
import { kycNeededPopup } from './KycBanner';
import { usePopup } from './Popup';
import { PrimaryButton } from './PrimaryButton';

/**
 * The customer's Kaapy credit:
 * - off: what it is and its terms (2% a month from the 1st), with a button to turn it on;
 * - on: how much udhaar they can still take at any Kaapy shop, out of their limit;
 * - blocked: a shop cashed out their khata, so they owe Kaapy; no udhaar until paid
 *   (with a Pay button when `onPay` is given).
 * Money in the customer's Kaapy wallet adds to what they can spend (`available` includes it).
 * The bar shows the part of the limit already used, in the owed colour.
 * `compact` (Home): when on, one white card with a single line ("You can still buy ₹40
 * on udhaar"), the limit and the bar; off and blocked look the same either way.
 */
export function KaapyCreditCard({
  credit,
  onPay,
  onKycNeeded,
  compact = false,
}: {
  credit: KaapyCredit;
  onPay?: () => void;
  /** Opens KYC when turning credit on needs it first. */
  onKycNeeded?: () => void;
  compact?: boolean;
}) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { showPopup } = usePopup();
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
    showPopup({
      icon: 'wallet',
      // The terms are written as short paragraphs: one point each.
      points: t('credit.terms', { limit: formatPaise(credit.limit) })
        .split(/\n\s*\n/)
        .map((point) => point.trim())
        .filter(Boolean),
      primary: { label: t('credit.agree'), onPress: turnOn },
      secondary: { label: t('common.cancel') },
      title: t('credit.termsTitle'),
      tone: 'gold',
    });
  }

  async function turnOn() {
    setIsTurningOn(true);
    setError(null);
    try {
      await turnOnCredit();
      showPopup({
        icon: 'check',
        message: t('credit.onNote', { limit: formatPaise(credit.limit) }),
        primary: { label: t('common.ok') },
        title: t('success.creditOn'),
      });
      markDataChanged();
    } catch (failure) {
      if (parseApiError(failure).code === 'kyc_required' && onKycNeeded) {
        showPopup(kycNeededPopup(t('kyc.requiredCustomer'), onKycNeeded));
      }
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
  const usedWidth = { width: `${Math.round(usedShare * 100)}%` } as const;

  if (compact) {
    return (
      <View accessibilityLabel={a11y} accessible style={styles.compactCard}>
        <View style={styles.compactTop}>
          <Text style={styles.compactLabel}>{t('credit.title')}</Text>
          <Text style={styles.compactLimit}>{t('credit.limitShort', { limit })}</Text>
        </View>
        <Text style={styles.compactMain}>{t('credit.canBuy', { amount: available })}</Text>
        <View style={[styles.track, styles.compactTrack]}>
          <View style={[styles.fill, usedWidth]} />
        </View>
        {wallet > 0 ? (
          <View style={[styles.pill, styles.walletPill]}>
            <Text style={[styles.pillText, styles.walletPillText]}>
              {t('credit.wallet', { amount: formatPaise(wallet) })}
            </Text>
          </View>
        ) : null}
        {credit.available > 0 ? null : <Text style={styles.compactNote}>{t('credit.noneLeft')}</Text>}
      </View>
    );
  }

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
        <View style={[styles.fill, usedWidth]} />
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
      fontSize: s.font(13),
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
    // The used part of the limit: owed money, so the owed orange.
    fill: {
      backgroundColor: palette.due,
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
    // Compact (Home): a white card, one line, the limit and the used bar.
    compactCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(6),
      marginBottom: s(12),
      paddingHorizontal: s(14),
      paddingVertical: s(12),
    },
    compactTop: {
      alignItems: 'flex-start',
      columnGap: s(10),
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
    },
    compactLabel: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(14),
      lineHeight: s.line(20),
    },
    compactLimit: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(13),
      lineHeight: s.line(20),
    },
    compactMain: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(16),
      lineHeight: s.line(22),
    },
    compactTrack: {
      backgroundColor: palette.track,
      marginBottom: 0,
      marginTop: s(2),
    },
    compactNote: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
      lineHeight: s.line(19),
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
