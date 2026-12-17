import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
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
import { MapPinIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import {
  askStep,
  isStepGranted,
  markPermissionsIntroDone,
  stepsForPlatform,
  type PermissionStepId,
} from '../services/permissions';
import { fonts, palette, radius, sizes } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { FadeIn, motion } from '../animations/motion';
import { t } from '../i18n';

type Props = {
  /** Called after the last step; the intro is already marked done. */
  onDone: () => void;
};

type Copy = { title: string; why: string; never: string };

function copyFor(step: PermissionStepId): Copy {
  return {
    never: t(`permissions.${step}.never`),
    title: t(`permissions.${step}.title`),
    why: t(`permissions.${step}.why`),
  };
}

const LOOK: Record<
  PermissionStepId,
  {
    color: string;
    tint: string;
    Icon: (props: { color: string; size: number }) => ReactNode;
  }
> = {
  location: { Icon: MapPinIcon, color: palette.teal, tint: palette.tealSoft },
};

type Stage = { kind: 'loading' } | { kind: 'permission'; index: number };

/**
 * First-launch intro: one permission per screen with the reason and what we
 * never do. Every step can be skipped with "Not now"; a refusal just moves on.
 * Shown once per install.
 */
export function PermissionsIntroScreen({ onDone }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);

  const [steps, setSteps] = useState<PermissionStepId[]>([]);
  const [stage, setStage] = useState<Stage>({ kind: 'loading' });
  const [isAsking, setIsAsking] = useState(false);
  /** The system answered without showing its box on this step. */
  const [notShown, setNotShown] = useState(false);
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

  const goToStep = useCallback(
    async (index: number, list: PermissionStepId[]) => {
      setNotShown(false);
      if (index >= list.length) {
        await finish();
        return;
      }
      setStage({ index, kind: 'permission' });
    },
    [finish],
  );

  // Steps the phone has already allowed are left out.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const all = stepsForPlatform();
      const granted = await Promise.all(all.map(step => isStepGranted(step)));
      const needed = all.filter((_, index) => !granted[index]);
      if (!isMounted.current) return;
      setSteps(needed);
      await goToStep(0, needed);
    })();
  }, [goToStep]);

  const current = stage.kind === 'permission' ? steps[stage.index] : null;

  // Back: previous step (the first step has no back; Android back leaves the app).
  const canGoBack = stage.kind === 'permission' && stage.index > 0;
  const goBack = useCallback(() => {
    setNotShown(false);
    if (stage.kind === 'permission' && stage.index > 0)
      setStage({ index: stage.index - 1, kind: 'permission' });
  }, [stage]);

  useEffect(() => {
    if (!canGoBack) return undefined;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        goBack();
        return true;
      },
    );
    return () => subscription.remove();
  }, [canGoBack, goBack]);

  // Coming back from Settings: if the owner turned it on there, move on.
  useEffect(() => {
    if (!notShown || !current || stage.kind !== 'permission') return undefined;
    const { index } = stage;
    const subscription = AppState.addEventListener('change', async state => {
      if (
        state === 'active' &&
        (await isStepGranted(current)) &&
        isMounted.current
      ) {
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

  if (stage.kind === 'loading') {
    return (
      <SafeAreaView style={[styles.safeArea, styles.center]}>
        <ActivityIndicator color={palette.accent} size="large" />
      </SafeAreaView>
    );
  }

  if (!current) return null;
  const copy = copyFor(current);
  const { Icon, color, tint } = LOOK[current];
  const position = stage.index + 1;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topRow}>
          {canGoBack ? (
            <BackButton onPress={goBack} />
          ) : (
            <View style={styles.backPlaceholder} />
          )}
          {/* With a single step there is no progress to show. */}
          {steps.length > 1 ? (
            <View
              accessibilityLabel={t('permissions.progress', {
                step: position,
                total: steps.length,
              })}
              accessible
              style={styles.progress}
            >
              <View style={styles.dots}>
                {steps.map((step, index) => (
                  <View
                    key={step}
                    style={[
                      styles.dot,
                      index === stage.index && styles.dotActive,
                    ]}
                  />
                ))}
              </View>
              <Text style={styles.progressText}>
                {t('permissions.progress', {
                  step: position,
                  total: steps.length,
                })}
              </Text>
            </View>
          ) : null}
        </View>

        {/* key: each permission step replays the entrance. */}
        <FadeIn duration={480} from="scale" key={`icon-${stage.index}`}>
          <View style={[styles.iconCircle, { backgroundColor: tint }]}>
            <Icon color={color} size={s(48)} />
          </View>
        </FadeIn>
        <FadeIn delay={motion.stagger * 2} key={`copy-${stage.index}`}>
          <Text accessibilityRole="header" style={styles.title}>
            {copy.title}
          </Text>

          <Text style={styles.label}>{t('permissions.whyTitle')}</Text>
          <Text style={styles.paragraph}>{copy.why}</Text>
          <Text style={styles.label}>{t('permissions.neverTitle')}</Text>
          <Text style={styles.paragraph}>{copy.never}</Text>
        </FadeIn>

        {notShown ? (
          <View style={styles.helper}>
            <FormMessage
              message={
                Platform.OS === 'ios'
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
        {/* Design board .ft: Allow and Not now side by side. */}
        <View style={styles.actions}>
          <PrimaryButton
            accessibilityLabel={t('permissions.allowFor', { title: copy.title })}
            disabled={isAsking}
            label={t('permissions.allow')}
            onPress={handleAllow}
            style={styles.action}
          />
          <Pressable
            accessibilityLabel={t('permissions.notNow')}
            accessibilityRole="button"
            disabled={isAsking}
            onPress={handleNotNow}
            style={({ pressed }) => [styles.action, styles.notNow, pressed && styles.pressed]}
          >
            <Text style={styles.notNowText}>{t('permissions.notNow')}</Text>
          </Pressable>
        </View>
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
      paddingBottom: s(26),
      paddingHorizontal: s(20),
      paddingTop: s(8),
    },
    topRow: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      minHeight: s(34),
    },
    backPlaceholder: {
      width: s(34),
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
    // Design board "Location permission": a big centred symbol, then a centred 21px title.
    iconCircle: {
      alignItems: 'center',
      alignSelf: 'center',
      borderRadius: s(48),
      height: s(96),
      justifyContent: 'center',
      marginTop: s(40),
      width: s(96),
    },
    title: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(21),
      lineHeight: s.line(27),
      marginBottom: s(14),
      marginTop: s(20),
      textAlign: 'center',
    },
    label: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(14),
      marginBottom: s(4),
    },
    // Design board .pp: 14px muted, line height 21, 14 below.
    paragraph: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginBottom: s(14),
    },
    helper: {
      gap: s(12),
      marginTop: s(6),
    },
    spacer: {
      flex: 1,
      minHeight: s(24),
    },
    actions: {
      flexDirection: 'row',
      gap: s(10),
    },
    action: {
      flex: 1,
    },
    // Design board .bt.x: a quiet outlined button.
    notNow: {
      alignItems: 'center',
      borderColor: palette.border,
      borderRadius: radius.button,
      borderWidth: 2,
      justifyContent: 'center',
      minHeight: s(sizes.buttonHeight),
      paddingHorizontal: s(16),
      paddingVertical: s(8),
    },
    notNowText: {
      color: palette.muted,
      ...fonts.bold,
      fontSize: s.font(16),
      lineHeight: s.line(21),
      textAlign: 'center',
    },
    pressed: {
      opacity: 0.7,
    },
  });
}
