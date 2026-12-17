import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { KycView } from '../api/kyc';
import { fetchBalanceReport } from '../api/reports';
import { fetchBank } from '../api/withdrawals';
import { useOptionalShop } from '../shop/ShopProvider';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { CheckIcon, ChevronRightIcon } from './icons';
import { usePopup } from './Popup';
import { PrimaryButton } from './PrimaryButton';

type FocusSource = { addListener?: (event: 'focus', listener: () => void) => () => void };

export type SetupStepKey = 'qr' | 'accept' | 'entry' | 'kyc' | 'bank';

export type SetupStep = {
  key: SetupStepKey;
  done: boolean;
  /** Shown under the title: what to do, or where things stand (KYC under review). */
  hint: string;
  title: string;
  /** Label of the button on the next step to do. */
  action: string;
};

const storageKey = (shopId: string, name: 'qrShown' | 'hidden') => `kaapy.setup.${shopId}.${name}`;

/** Remembers that this shop has opened its QR code (the first Get started step). */
export function markQrShown(shopId: string): void {
  AsyncStorage.setItem(storageKey(shopId, 'qrShown'), '1').catch(() => undefined);
}

type SetupInput = {
  /** Customers with a khata at this shop (null until known). */
  totalCustomers: number | null;
  pendingRequests: number;
  kyc: KycView | null;
};

/**
 * The shop's first steps, in order: show the QR code, accept a customer, add
 * an entry, then KYC and a bank account (to get paid). Null while loading,
 * once every step is done, or after the owner hides the list. Checked again
 * whenever the screen comes back into view.
 */
export function useGettingStarted(input: SetupInput, navigation?: FocusSource) {
  const { t } = useTranslation();
  const shopId = useOptionalShop()?.shop?.id ?? 'shop';
  const [qrShown, setQrShown] = useState(false);
  const [hidden, setHidden] = useState<boolean | null>(null);
  const [hasEntry, setHasEntry] = useState<boolean | null>(null);
  // Null until known; undefined when the server can't say (left out then).
  const [hasBank, setHasBank] = useState<boolean | null | undefined>(null);

  const refresh = useCallback(() => {
    Promise.all([AsyncStorage.getItem(storageKey(shopId, 'qrShown')), AsyncStorage.getItem(storageKey(shopId, 'hidden'))])
      .then(([qr, hide]) => {
        setQrShown(qr === '1');
        setHidden(hide === '1');
      })
      .catch(() => setHidden(false));
    fetchBalanceReport('all')
      .then((report) => setHasEntry(report.givenCount + report.receivedCount > 0))
      .catch(() => undefined);
    fetchBank()
      .then((bank) => setHasBank(bank !== null))
      .catch(() => setHasBank((known) => known ?? undefined));
  }, [shopId]);

  useEffect(() => {
    refresh();
    return navigation?.addListener?.('focus', refresh);
  }, [navigation, refresh]);

  const hide = useCallback(() => {
    setHidden(true);
    AsyncStorage.setItem(storageKey(shopId, 'hidden'), '1').catch(() => undefined);
  }, [shopId]);

  const { kyc, pendingRequests, totalCustomers } = input;
  if (hidden !== false || totalCustomers === null || hasEntry === null || hasBank === null) {
    return { hide, steps: null };
  }

  const hasCustomer = totalCustomers > 0;
  const steps: SetupStep[] = [
    {
      action: t('setup.qr.action'),
      done: qrShown || hasCustomer || pendingRequests > 0,
      hint: t('setup.qr.hint'),
      key: 'qr',
      title: t('setup.qr.title'),
    },
    {
      action: pendingRequests > 0 ? t('setup.accept.actionRequests') : t('setup.qr.action'),
      done: hasCustomer,
      hint: pendingRequests > 0 ? t('setup.accept.hintWaiting', { number: pendingRequests }) : t('setup.accept.hint'),
      key: 'accept',
      title: t('setup.accept.title'),
    },
    {
      action: t('setup.entry.action'),
      done: hasEntry,
      hint: t('setup.entry.hint'),
      key: 'entry',
      title: t('setup.entry.title'),
    },
  ];
  if (kyc?.available) {
    steps.push({
      action: kyc.status === 'rejected' ? t('setup.kyc.actionRetry') : t('setup.kyc.action'),
      // Sent and waiting counts as done for now: nothing more the owner can do.
      done: kyc.status === 'verified' || kyc.status === 'pending_review',
      hint:
        kyc.status === 'pending_review'
          ? t('setup.kyc.pending')
          : kyc.status === 'rejected'
            ? t('setup.kyc.rejected')
            : t('setup.kyc.hint'),
      key: 'kyc',
      title: t('setup.kyc.title'),
    });
  }
  if (hasBank !== undefined) {
    steps.push({
      action: t('setup.bank.action'),
      done: hasBank,
      hint: t('setup.bank.hint'),
      key: 'bank',
      title: t('setup.bank.title'),
    });
  }
  return { hide, steps: steps.every((step) => step.done) ? null : steps };
}

type CardProps = {
  steps: SetupStep[];
  onStep: (key: SetupStepKey) => void;
  onHide: () => void;
};

/**
 * "Get started", compact: the next step with its button and a progress bar.
 * "See all steps" opens the full list with ticks (and the option to stop
 * showing the card).
 */
export function GettingStartedCard({ steps, onStep, onHide }: CardProps) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { showPopup } = usePopup();
  const [expanded, setExpanded] = useState(false);
  const doneCount = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done) ?? steps[steps.length - 1];

  function confirmHide() {
    showPopup({
      icon: 'hide',
      message: t('setup.hideText'),
      primary: { label: t('setup.hide'), onPress: onHide },
      secondary: { label: t('common.cancel') },
      title: t('setup.hideTitle'),
      tone: 'gold',
    });
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {t('setup.title')}
      </Text>
      <View
        accessibilityLabel={t('setup.progress', { done: doneCount, total: steps.length })}
        accessibilityRole="progressbar"
        accessibilityValue={{ max: steps.length, min: 0, now: doneCount }}
        accessible
        style={styles.track}
      >
        <View style={[styles.fill, { width: `${(doneCount / steps.length) * 100}%` }]} />
      </View>
      <Text style={styles.nextTitle}>
        {t('setup.stepOf', { step: Math.min(doneCount + 1, steps.length), title: next.title, total: steps.length })}
      </Text>
      <PrimaryButton label={next.action} onPress={() => onStep(next.key)} style={styles.button} />

      {expanded ? (
        <View style={styles.list}>
          {steps.map((step, index) => {
            const isNext = step === next;
            const dot = (
              <View style={[styles.dot, step.done && styles.dotDone, isNext && styles.dotNext]}>
                {step.done ? (
                  <CheckIcon color={palette.onAccent} size={s(14)} />
                ) : (
                  <Text style={[styles.dotText, isNext && styles.dotTextNext]}>{index + 1}</Text>
                )}
              </View>
            );
            const copy = (
              <View style={styles.stepCopy}>
                <Text style={[styles.stepTitle, step.done && styles.stepTitleDone]}>{step.title}</Text>
                {step.done && step.key !== 'kyc' ? null : <Text style={styles.stepHint}>{step.hint}</Text>}
              </View>
            );
            // The next step's button is above; the other open steps open with a tap on the row.
            if (step.done || isNext) {
              return (
                <View
                  accessibilityLabel={`${step.title}. ${step.done ? t('setup.done') : step.hint}`}
                  accessible
                  key={step.key}
                  style={[styles.step, isNext && styles.stepNext]}
                >
                  {dot}
                  {copy}
                </View>
              );
            }
            return (
              <Pressable
                accessibilityLabel={`${step.title}. ${step.hint}`}
                accessibilityRole="button"
                key={step.key}
                onPress={() => onStep(step.key)}
                style={({ pressed }) => [styles.step, pressed && styles.pressed]}
              >
                {dot}
                {copy}
                <ChevronRightIcon color={palette.muted} size={s(18)} />
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="button" onPress={confirmHide} style={styles.link}>
            <Text style={styles.dismissText}>{t('setup.dismiss')}</Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((open) => !open)}
        style={styles.link}
      >
        <Text style={styles.linkText}>{expanded ? t('setup.hideSteps') : t('setup.seeAll')}</Text>
      </Pressable>
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      marginBottom: s(12),
      padding: s(14),
    },
    title: { color: palette.text, ...fonts.bold, fontSize: s.font(17), lineHeight: s.line(23) },
    track: {
      backgroundColor: palette.track,
      borderRadius: radius.pill,
      height: s(6),
      marginBottom: s(10),
      marginTop: s(8),
      overflow: 'hidden',
    },
    fill: { backgroundColor: palette.accent, borderRadius: radius.pill, height: '100%' },
    nextTitle: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15), lineHeight: s.line(21) },
    button: { marginTop: s(10) },
    list: { gap: s(2), marginTop: s(12) },
    step: {
      alignItems: 'flex-start',
      borderRadius: radius.input,
      flexDirection: 'row',
      gap: s(12),
      paddingHorizontal: s(8),
      paddingVertical: s(10),
    },
    stepNext: { backgroundColor: palette.accentSoft },
    pressed: { opacity: 0.7 },
    dot: {
      alignItems: 'center',
      borderColor: palette.border,
      borderRadius: s(13),
      borderWidth: 1.5,
      height: s(26),
      justifyContent: 'center',
      width: s(26),
    },
    dotDone: { backgroundColor: palette.accent, borderColor: palette.accent },
    dotNext: { borderColor: palette.accent },
    dotText: { color: palette.muted, ...fonts.bold, fontSize: s.font(13) },
    dotTextNext: { color: palette.accent },
    stepCopy: { flex: 1, gap: s(2), paddingTop: s(2) },
    stepTitle: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15), lineHeight: s.line(21) },
    stepTitleDone: { color: palette.muted, textDecorationLine: 'line-through' },
    stepHint: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(18) },
    // Text links: at least 44dp tall to tap.
    link: { alignItems: 'center', justifyContent: 'center', marginTop: s(4), minHeight: s(44) },
    linkText: { color: palette.accent, ...fonts.bold, fontSize: s.font(14), textAlign: 'center' },
    dismissText: { color: palette.muted, ...fonts.semiBold, fontSize: s.font(14), textAlign: 'center' },
  });
}
