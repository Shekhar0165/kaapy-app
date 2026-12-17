import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Alert, Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { motion, useReduceMotion } from '../animations/motion';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import {
  AlertIcon,
  BankIcon,
  CameraIcon,
  CheckIcon,
  ClockIcon,
  EyeOffIcon,
  LogOutIcon,
  MapPinIcon,
  PhoneIcon,
  ShieldCheckIcon,
  WalletIcon,
} from './icons';
import { PrimaryButton } from './PrimaryButton';
import { SecondaryButton } from './SecondaryButton';

export type PopupIcon =
  | 'check'
  | 'shield'
  | 'wallet'
  | 'bank'
  | 'clock'
  | 'logout'
  | 'phone'
  | 'location'
  | 'camera'
  | 'hide'
  | 'alert';
export type PopupTone = 'good' | 'gold' | 'danger';

type PopupButton = { label: string; onPress?: () => void };

export type PopupOptions = {
  icon: PopupIcon;
  /** good: green (done, approved). gold: something to agree to or do first. danger: log out, remove, failed. */
  tone?: PopupTone;
  title: string;
  message?: string;
  /** Shown as a short ticked list under the message: terms, or what changes now. */
  points?: string[];
  /** The main button. Closes the popup, then runs onPress. */
  primary: PopupButton;
  /** A second real choice, as an outlined button under the main one (Choose from gallery). */
  alternate?: PopupButton;
  /** A quiet text button under it (Cancel, Not now). Back and a tap outside do the same. */
  secondary?: PopupButton;
};

type PopupContextValue = { showPopup: (options: PopupOptions) => void };

const PopupContext = createContext<PopupContextValue | null>(null);

/** Outside the provider (isolated renders): the same choice as a system dialog. */
const ALERT_FALLBACK: PopupContextValue = {
  showPopup: ({ title, message, points, primary, alternate, secondary, tone }) => {
    const body = [message, ...(points ?? [])].filter(Boolean).join('\n\n') || undefined;
    Alert.alert(title, body, [
      ...(secondary ? [{ onPress: secondary.onPress, style: 'cancel' as const, text: secondary.label }] : []),
      ...(alternate ? [{ onPress: alternate.onPress, text: alternate.label }] : []),
      { onPress: primary.onPress, style: tone === 'danger' ? ('destructive' as const) : undefined, text: primary.label },
    ]);
  },
};

/**
 * Kaapy's popup: a card that slides up from the bottom with a big round icon,
 * a title, a short message or list, and one main button. Used before an
 * important step (terms to agree to, KYC needed first) and after one (KYC
 * verified, credit on), with what to do next. It stays until a button is tapped.
 */
export function PopupProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<(PopupOptions & { key: number }) | null>(null);

  const showPopup = useCallback((options: PopupOptions) => {
    setCurrent({ ...options, key: Date.now() });
  }, []);

  const value = useMemo(() => ({ showPopup }), [showPopup]);

  const close = useCallback((button?: PopupButton) => {
    setCurrent(null);
    button?.onPress?.();
  }, []);

  return (
    <PopupContext.Provider value={value}>
      {children}
      {current ? <PopupSheet key={current.key} onClose={close} options={current} /> : null}
    </PopupContext.Provider>
  );
}

/** `showPopup({ icon, title, message, points, primary, secondary })`. */
export function usePopup(): PopupContextValue {
  return useContext(PopupContext) ?? ALERT_FALLBACK;
}

function PopupSheet({ options, onClose }: { options: PopupOptions; onClose: (button?: PopupButton) => void }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const enter = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const tone = options.tone ?? 'good';

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility([options.title, options.message].filter(Boolean).join('. '));
    if (reduce) return;
    const animation = Animated.spring(enter, { ...motion.spring, damping: 16, toValue: 1 });
    animation.start();
    return () => animation.stop();
  }, [enter, options.message, options.title, reduce]);

  // Back and a tap outside count as the quiet button (or just close when there is none).
  const dismiss = () => onClose(options.secondary);

  return (
    <Modal animationType="none" onRequestClose={dismiss} statusBarTranslucent transparent visible>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: enter }]}>
        <Pressable accessibilityElementsHidden importantForAccessibility="no" onPress={dismiss} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <View pointerEvents="box-none" style={styles.bottom}>
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, s(12)) + s(12) },
            { transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [s(420), 0] }) }] },
          ]}
        >
          <View style={styles.handle} />
          <View style={[styles.iconCircle, TONES[tone].circle(styles)]}>
            <PopupIconView color={TONES[tone].onColor} icon={options.icon} size={s(34)} />
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            {options.title}
          </Text>
          {options.message ? <Text style={styles.message}>{options.message}</Text> : null}
          {options.points?.length ? (
            <View style={styles.points}>
              {options.points.map((point) => (
                <View key={point} style={styles.point}>
                  <View style={styles.pointDot}>
                    <CheckIcon color={palette.accent} size={s(14)} strokeWidth={3} />
                  </View>
                  <Text style={styles.pointText}>{point}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <PrimaryButton
            color={TONES[tone].color}
            label={options.primary.label}
            onPress={() => onClose(options.primary)}
            style={styles.primary}
            textColor={TONES[tone].onColor}
          />
          {options.alternate ? (
            <SecondaryButton label={options.alternate.label} onPress={() => onClose(options.alternate)} style={styles.alternate} />
          ) : null}
          {options.secondary ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => onClose(options.secondary)}
              style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>{options.secondary.label}</Text>
            </Pressable>
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

type Styles = ReturnType<typeof createStyles>;

/** Icon circle, main button and the colour on them, per tone. */
const TONES: Record<PopupTone, { color: string; onColor: string; circle: (styles: Styles) => object }> = {
  danger: { circle: (styles) => styles.iconDanger, color: palette.danger, onColor: palette.onAccent },
  gold: { circle: (styles) => styles.iconGold, color: palette.gold, onColor: palette.onGold },
  good: { circle: (styles) => styles.iconGood, color: palette.accent, onColor: palette.onAccent },
};

const ICONS: Record<Exclude<PopupIcon, 'check'>, (props: { color: string; size: number }) => ReactNode> = {
  alert: AlertIcon,
  bank: BankIcon,
  camera: CameraIcon,
  clock: ClockIcon,
  hide: EyeOffIcon,
  location: MapPinIcon,
  logout: LogOutIcon,
  phone: PhoneIcon,
  shield: ShieldCheckIcon,
  wallet: WalletIcon,
};

function PopupIconView({ icon, color, size }: { icon: PopupIcon; color: string; size: number }) {
  if (icon === 'check') return <CheckIcon color={color} size={size} strokeWidth={3} />;
  const Icon = ICONS[icon];
  return <Icon color={color} size={size} />;
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    scrim: { backgroundColor: 'rgba(16, 28, 22, 0.45)' },
    bottom: { flex: 1, justifyContent: 'flex-end' },
    sheet: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderTopLeftRadius: radius.hero,
      borderTopRightRadius: radius.hero,
      paddingHorizontal: s(22),
      paddingTop: s(10),
    },
    handle: {
      backgroundColor: palette.border,
      borderRadius: radius.pill,
      height: s(5),
      marginBottom: s(18),
      width: s(44),
    },
    iconCircle: {
      alignItems: 'center',
      borderRadius: s(38),
      borderWidth: s(6),
      height: s(76),
      justifyContent: 'center',
      marginBottom: s(14),
      width: s(76),
    },
    iconGood: { backgroundColor: palette.accent, borderColor: palette.accentSoft },
    iconGold: { backgroundColor: palette.gold, borderColor: palette.goldSoft },
    iconDanger: { backgroundColor: palette.danger, borderColor: palette.dangerSoft },
    title: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(21),
      lineHeight: s.line(28),
      textAlign: 'center',
    },
    message: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(22),
      marginTop: s(6),
      textAlign: 'center',
    },
    points: {
      alignSelf: 'stretch',
      backgroundColor: palette.background,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(12),
      marginTop: s(14),
      padding: s(14),
    },
    point: { alignItems: 'flex-start', flexDirection: 'row', gap: s(10) },
    pointDot: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(11),
      height: s(22),
      justifyContent: 'center',
      marginTop: s(1),
      width: s(22),
    },
    pointText: {
      color: palette.text,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
    },
    primary: { alignSelf: 'stretch', marginTop: s(18) },
    alternate: { alignSelf: 'stretch', marginTop: s(10) },
    secondary: { alignItems: 'center', alignSelf: 'stretch', marginTop: s(4), paddingVertical: s(12) },
    secondaryText: { color: palette.muted, ...fonts.semiBold, fontSize: s.font(15) },
    pressed: { opacity: 0.6 },
  });
}
