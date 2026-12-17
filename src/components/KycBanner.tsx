import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { KycView } from '../api/kyc';
import { t as translate } from '../i18n';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { ChevronRightIcon } from './icons';
import type { PopupOptions } from './Popup';

type FocusSource = { addListener?: (event: 'focus', listener: () => void) => () => void };

/**
 * The KYC status (null until known, or when loading failed): loaded on mount
 * and again whenever the screen comes back into focus.
 */
export function useKycStatus(load: () => Promise<KycView>, navigation?: FocusSource): KycView | null {
  const [kyc, setKyc] = useState<KycView | null>(null);
  const refresh = useCallback(() => {
    Promise.resolve()
      .then(load)
      .then(setKyc)
      .catch(() => undefined);
  }, [load]);
  useEffect(() => {
    refresh();
    return navigation?.addListener?.('focus', refresh);
  }, [navigation, refresh]);
  return kyc;
}

/** The popup when an action needs KYC first: Complete KYC, or Not now. */
export function kycNeededPopup(message: string, onGoToKyc: () => void): PopupOptions {
  return {
    icon: 'shield',
    message,
    primary: { label: translate('kyc.goToKyc'), onPress: onGoToKyc },
    secondary: { label: translate('common.notNow') },
    title: translate('kyc.requiredTitle'),
    tone: 'gold',
  };
}

/** Asks to complete KYC until it is verified. Hidden when KYC isn't set up on the server. */
export function KycBanner({ kyc, onPress }: { kyc: KycView | null; onPress: () => void }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  if (!kyc || !kyc.available || kyc.status === 'verified') return null;
  const title =
    kyc.status === 'pending_review'
      ? t('kyc.bannerPending')
      : kyc.status === 'rejected'
        ? t('kyc.bannerRejected')
        : t('kyc.bannerNone');
  const isProblem = kyc.status === 'rejected';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.banner, isProblem && styles.problem, pressed && styles.pressed]}
    >
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.hint}>{kyc.status === 'pending_review' ? t('kyc.pendingNote') : t('kyc.bannerHint')}</Text>
      </View>
      <ChevronRightIcon color={palette.text} size={s(18)} />
    </Pressable>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    banner: {
      alignItems: 'center',
      backgroundColor: palette.goldSoft,
      borderColor: palette.gold,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(10),
      marginBottom: s(12),
      paddingHorizontal: s(14),
      paddingVertical: s(12),
    },
    problem: { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
    pressed: { opacity: 0.7 },
    copy: { flex: 1, gap: s(2) },
    title: { color: palette.text, ...fonts.bold, fontSize: s.font(15) },
    hint: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(18) },
  });
}
