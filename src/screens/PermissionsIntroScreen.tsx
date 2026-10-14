import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '../components/BackButton';
import { FormMessage } from '../components/FormMessage';
import { CheckIcon, ContactBookIcon, MapPinIcon, MessageIcon, SimCardIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import {
  askStep,
  isStepGranted,
  markPermissionsIntroDone,
  stepsForPlatform,
  type PermissionStepId,
} from '../services/permissions';
import { getSimInventory, loadSavedSim, saveSim, simLabel, type ActiveSim } from '../services/simChoice';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { t } from '../i18n';

type Props = {
  /** Called after the last step; the intro is already marked done. */
  onDone: () => void;
};

type Copy = { title: string; why: string; never: string };

function copyFor(step: PermissionStepId): Copy {
  const why =
    step === 'contacts' && Platform.OS === 'ios'
      ? t('permissions.contacts.whyIos')
      : t(`permissions.${step}.why`);
  return { never: t(`permissions.${step}.never`), title: t(`permissions.${step}.title`), why };
}

const LOOK: Record<
  PermissionStepId,
  { color: string; tint: string; Icon: (props: { color: string; size: number }) => ReactNode }
> = {
  contacts: { Icon: ContactBookIcon, color: palette.accent, tint: palette.accentSoft },
  location: { Icon: MapPinIcon, color: palette.teal, tint: palette.tealSoft },
  phone: { Icon: SimCardIcon, color: palette.accent, tint: palette.accentSoft },
  sms: { Icon: MessageIcon, color: palette.teal, tint: palette.tealSoft },
};

/** The SIM step comes after the permission steps, only if SIMs can be listed. */
type Stage = { kind: 'loading' } | { kind: 'permission'; index: number } | { kind: 'sim'; sims: ActiveSim[] };

/**
 * First-launch intro: one permission per screen with the reason and what we
 * never do, then (Android) which SIM sends customer SMS. Every step can be
 * skipped with "Not now"; a refusal just moves on. Shown once per install.
 */
export function PermissionsIntroScreen({ onDone }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);

  const [steps, setSteps] = useState<PermissionStepId[]>([]);
  const [stage, setStage] = useState<Stage>({ kind: 'loading' });
  const [isAsking, setIsAsking] = useState(false);
  /** The system answered without showing its box on this step. */
  const [notShown, setNotShown] = useState(false);
  const [selectedSim, setSelectedSim] = useState<number | null>(null);
  const isMounted = useRef(true);
  const finished = useRef(false);
  const started = useRef(false);

  useEffect(
    () => () => {
      isMounted.current = false;
    },
    [],
  );

  const finish = useCallback(async () => {
    if (finished.current) return;
    finished.current = true;
    await markPermissionsIntroDone();
    onDone();
  }, [onDone]);

  /** After the permission steps: the SIM choice, if READ_PHONE_STATE is allowed and SIMs exist. */
  const goToSimStepOrFinish = useCallback(async () => {
    if (Platform.OS !== 'android' || !(await isStepGranted('phone'))) {
      await finish();
      return;
    }
    const inventory = await getSimInventory();
    if (!inventory.canList || inventory.sims.length === 0) {
      await finish();
      return;
    }
    const saved = await loadSavedSim();
    const savedStillActive = inventory.sims.find((sim) => sim.subscriptionId === saved?.subscriptionId);
    if (!isMounted.current) return;
    setSelectedSim((savedStillActive ?? inventory.sims[0]).subscriptionId);
    setStage({ kind: 'sim', sims: inventory.sims });
  }, [finish]);

  const goToStep = useCallback(
    async (index: number, list: PermissionStepId[]) => {
      setNotShown(false);
      if (index >= list.length) {
        await goToSimStepOrFinish();
        return;
      }
      setStage({ index, kind: 'permission' });
    },
    [goToSimStepOrFinish],
  );

  // Steps the phone has already allowed are left out.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const all = stepsForPlatform();
      const granted = await Promise.all(all.map((step) => isStepGranted(step)));
      const needed = all.filter((_, index) => !granted[index]);
      if (!isMounted.current) return;
      setSteps(needed);
      await goToStep(0, needed);
    })();
  }, [goToStep]);

  const current = stage.kind === 'permission' ? steps[stage.index] : null;

  // Back: previous step (the first step has no back; Android back leaves the app).
  const canGoBack =
    (stage.kind === 'permission' && stage.index > 0) || (stage.kind === 'sim' && steps.length > 0);
  const goBack = useCallback(() => {
    setNotShown(false);
    if (stage.kind === 'permission' && stage.index > 0) setStage({ index: stage.index - 1, kind: 'permission' });
    if (stage.kind === 'sim' && steps.length > 0) setStage({ index: steps.length - 1, kind: 'permission' });
  }, [stage, steps.length]);

  useEffect(() => {
    if (!canGoBack) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [canGoBack, goBack]);

  // Coming back from Settings: if the owner turned it on there, move on.
  useEffect(() => {
    if (!notShown || !current || stage.kind !== 'permission') return undefined;
    const { index } = stage;
    const subscription = AppState.addEventListener('change', async (state) => {
      if (state === 'active' && (await isStepGranted(current)) && isMounted.current) {
        await goToStep(index + 1, steps);
      }
    });
    return () => subscription.remove();
  }, [current, goToStep, notShown, stage, steps]);

  async function handleAllow() {
    if (!current || stage.kind !== 'permission') return;
    setIsAsking(true);
    let result: Awaited<ReturnType<typeof askStep>>;
    try {
      result = await askStep(current);
    } catch {
      result = 'denied';
    }
    if (!isMounted.current) return;
    setIsAsking(false);
    if (result === 'not_shown') {
      setNotShown(true);
      return;
    }
    await goToStep(stage.index + 1, steps);
  }

  async function handleNotNow() {
    if (stage.kind !== 'permission') return;
    await goToStep(stage.index + 1, steps);
  }

  async function handleSimContinue() {
    if (stage.kind !== 'sim') return;
    const sim = stage.sims.find((item) => item.subscriptionId === selectedSim) ?? stage.sims[0];
    await saveSim(sim);
    await finish();
  }

  if (stage.kind === 'loading') {
    return (
      <SafeAreaView style={[styles.safeArea, styles.center]}>
        <ActivityIndicator color={palette.accent} size="large" />
      </SafeAreaView>
    );
  }

  if (stage.kind === 'sim') {
    const isSingle = stage.sims.length === 1;
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.topRow}>{canGoBack ? <BackButton onPress={goBack} /> : <View />}</View>
          <View style={[styles.iconCircle, { backgroundColor: palette.accentSoft }]}>
            <SimCardIcon color={palette.accent} size={s(48)} />
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            {t('permissions.sim.title')}
          </Text>
          <Text style={styles.paragraph}>
            {isSingle
              ? t('permissions.sim.willBeUsed', { sim: simLabel(stage.sims[0]) })
              : t('permissions.sim.subtitle')}
          </Text>

          <View accessibilityRole="radiogroup" style={styles.simList}>
            {stage.sims.map((sim) => {
              const isSelected = sim.subscriptionId === selectedSim;
              return (
                <Pressable
                  key={sim.subscriptionId}
                  accessibilityLabel={t('permissions.sim.useSim', { sim: simLabel(sim) })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isSelected, selected: isSelected }}
                  onPress={() => setSelectedSim(sim.subscriptionId)}
                  style={({ pressed }) => [
                    styles.simCard,
                    isSelected && styles.simCardSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.simIcon, isSelected && styles.simIconSelected]}>
                    <SimCardIcon color={isSelected ? palette.onAccent : palette.muted} size={s(22)} />
                  </View>
                  <Text style={styles.simLabel}>{simLabel(sim)}</Text>
                  {isSelected ? (
                    <View style={styles.check}>
                      <CheckIcon color={palette.accent} size={s(20)} strokeWidth={2.5} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          <View style={styles.spacer} />
          <PrimaryButton
            accessibilityLabel={t('common.continue')}
            label={t('common.continue')}
            onPress={handleSimContinue}
          />
          {isSingle ? null : <Text style={styles.note}>{t('permissions.sim.changeLater')}</Text>}
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!current) return null;
  const copy = copyFor(current);
  const { Icon, color, tint } = LOOK[current];
  const position = stage.index + 1;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topRow}>
          {canGoBack ? <BackButton onPress={goBack} /> : <View style={styles.backPlaceholder} />}
          <View
            accessibilityLabel={t('permissions.progress', { step: position, total: steps.length })}
            accessible
            style={styles.progress}
          >
            <View style={styles.dots}>
              {steps.map((step, index) => (
                <View key={step} style={[styles.dot, index === stage.index && styles.dotActive]} />
              ))}
            </View>
            <Text style={styles.progressText}>{t('permissions.progress', { step: position, total: steps.length })}</Text>
          </View>
        </View>

        <View style={[styles.iconCircle, { backgroundColor: tint }]}>
          <Icon color={color} size={s(48)} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {copy.title}
        </Text>

        <Text style={styles.label}>{t('permissions.whyTitle')}</Text>
        <Text style={styles.paragraph}>{copy.why}</Text>
        <Text style={styles.label}>{t('permissions.neverTitle')}</Text>
        <Text style={styles.never}>{copy.never}</Text>

        {notShown ? (
          <View style={styles.helper}>
            <FormMessage
              message={
                current === 'sms' && Platform.OS === 'android' && Number(Platform.Version) >= 33
                  ? t('permissions.notShownSms')
                  : Platform.OS === 'ios'
                    ? t('permissions.notShownIos')
                    : t('permissions.notShown')
              }
              tone="info"
            />
            <SecondaryButton
              accessibilityLabel={t('common.openSettings')}
              label={t('common.openSettings')}
              onPress={() => Linking.openSettings()}
            />
          </View>
        ) : null}

        <View style={styles.spacer} />
        <PrimaryButton
          accessibilityLabel={t('permissions.allowFor', { title: copy.title })}
          disabled={isAsking}
          label={t('permissions.allow')}
          onPress={handleAllow}
        />
        <Pressable
          accessibilityLabel={t('permissions.notNow')}
          accessibilityRole="button"
          disabled={isAsking}
          hitSlop={8}
          onPress={handleNotNow}
          style={({ pressed }) => [styles.notNow, pressed && styles.pressed]}
        >
          <Text style={styles.notNowText}>{t('permissions.notNow')}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    center: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    content: {
      flexGrow: 1,
      paddingBottom: s(24),
      paddingHorizontal: s(24),
      paddingTop: s(16),
    },
    topRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      minHeight: s(44),
    },
    backPlaceholder: {
      width: s(44),
    },
    progress: {
      alignItems: 'flex-end',
      gap: s(6),
    },
    dots: {
      flexDirection: 'row',
      gap: s(6),
    },
    dot: {
      backgroundColor: palette.border,
      borderRadius: s(4),
      height: s(8),
      width: s(8),
    },
    dotActive: {
      backgroundColor: palette.accent,
      width: s(22),
    },
    progressText: {
      color: palette.muted,
      ...fonts.semiBold,
      fontSize: s.font(13),
    },
    iconCircle: {
      alignItems: 'center',
      alignSelf: 'center',
      borderRadius: s(56),
      height: s(112),
      justifyContent: 'center',
      marginTop: s(24),
      width: s(112),
    },
    title: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(28),
      letterSpacing: -0.4,
      marginTop: s(28),
    },
    label: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(15),
      marginTop: s(20),
    },
    paragraph: {
      color: palette.text,
      ...fonts.regular,
      fontSize: s.font(16),
      lineHeight: s.line(24),
      marginTop: s(6),
    },
    never: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(22),
      marginTop: s(6),
    },
    helper: {
      gap: s(12),
      marginTop: s(20),
    },
    spacer: {
      flex: 1,
      minHeight: s(28),
    },
    notNow: {
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: s(8),
      minHeight: s(48),
    },
    notNowText: {
      color: palette.muted,
      ...fonts.bold,
      fontSize: s.font(16),
    },
    pressed: {
      opacity: 0.7,
    },
    simList: {
      gap: s(12),
      marginTop: s(24),
    },
    simCard: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: s(14),
      minHeight: s(76),
      paddingHorizontal: s(18),
    },
    simCardSelected: {
      backgroundColor: palette.accentSoft,
      borderColor: palette.accent,
      borderWidth: 2,
    },
    simIcon: {
      alignItems: 'center',
      backgroundColor: palette.track,
      borderRadius: s(22),
      height: s(44),
      justifyContent: 'center',
      width: s(44),
    },
    simIconSelected: {
      backgroundColor: palette.accent,
    },
    simLabel: {
      color: palette.text,
      flex: 1,
      ...fonts.bold,
      fontSize: s.font(17),
    },
    check: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    note: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      marginTop: s(14),
      textAlign: 'center',
    },
  });
}
