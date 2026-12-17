import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useReduceMotion } from '../animations/motion';
import { palette, radius } from '../theme/theme';
import { useScale } from '../theme/useScale';

/*
 * Skeleton loading: grey shapes where a screen's text, amounts and rows will
 * appear, so nothing jumps when the data arrives. A Skeleton group glows with
 * one soft pulse (all its bones together, on the native thread); with reduced
 * motion it stays still. Bones are plain views: lay them out like the real
 * screen.
 */

type SkeletonProps = {
  children: ReactNode;
  /** Read by screen readers instead of the shapes. Defaults to "Loading...". */
  label?: string;
  style?: StyleProp<ViewStyle>;
};

/** A group of bones that pulse together. */
export function Skeleton({ children, label, style }: SkeletonProps) {
  const { t } = useTranslation();
  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { duration: 750, easing: Easing.inOut(Easing.sin), toValue: 1, useNativeDriver: true }),
        Animated.timing(pulse, { duration: 750, easing: Easing.inOut(Easing.sin), toValue: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduce]);

  return (
    <Animated.View
      accessibilityLabel={label ?? t('common.loading')}
      accessibilityRole="progressbar"
      accessible
      style={[style, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.5] }) }]}
      testID="skeleton"
    >
      {children}
    </Animated.View>
  );
}

type BoneProps = {
  width?: DimensionValue;
  /** In dp before scaling (default 12, a line of body text). */
  height?: number;
  /** Corner radius in dp before scaling; defaults to a soft 6. */
  round?: number;
  /** On the green hero cards: a light bone instead of a grey one. */
  onAccent?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** One grey bar: a line of text, an amount, a button. */
export function Bone({ width = '100%', height = 12, round = 6, onAccent, style }: BoneProps) {
  const { s } = useScale();
  return (
    <View
      style={[
        styles.bone,
        onAccent && styles.onAccent,
        { borderRadius: s(round), height: s(height), width },
        style,
      ]}
    />
  );
}

/** A round bone: an avatar or an icon. */
export function BoneCircle({ size = 40, onAccent, style }: { size?: number; onAccent?: boolean; style?: StyleProp<ViewStyle> }) {
  const { s } = useScale();
  return (
    <View
      style={[styles.bone, onAccent && styles.onAccent, { borderRadius: s(size) / 2, height: s(size), width: s(size) }, style]}
    />
  );
}

/** A few lines of text, the last one shorter. */
export function BoneText({ lines = 2, gap = 8, lastWidth = '60%' }: { lines?: number; gap?: number; lastWidth?: DimensionValue }) {
  const { s } = useScale();
  return (
    <View style={{ gap: s(gap) }}>
      {Array.from({ length: lines }).map((_, index) => (
        <Bone key={index} width={index === lines - 1 && lines > 1 ? lastWidth : '100%'} />
      ))}
    </View>
  );
}

/** A white card around bones, like the app's cards. */
export function BoneCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { s } = useScale();
  return <View style={[styles.card, { gap: s(10), padding: s(16) }, style]}>{children}</View>;
}

/** The app's usual list row: avatar, name and date, amount on the right. */
export function BoneRow({ avatar = true, amount = true, divider = true }: { avatar?: boolean; amount?: boolean; divider?: boolean }) {
  const { s } = useScale();
  return (
    <View style={[styles.row, { gap: s(12), paddingVertical: s(14) }, divider && styles.divider]}>
      {avatar ? <BoneCircle /> : null}
      <View style={[styles.rowCopy, { gap: s(8) }]}>
        <Bone width="60%" />
        <Bone height={10} width="35%" />
      </View>
      {amount ? <Bone width={s(60)} /> : null}
    </View>
  );
}

/** Several list rows. */
export function BoneRows({ count = 6, avatar, amount }: { count?: number; avatar?: boolean; amount?: boolean }) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <BoneRow key={index} amount={amount} avatar={avatar} divider={index < count - 1} />
      ))}
    </>
  );
}

/** "Loading more" at the end of a long list: two rows instead of a spinner. */
export function SkeletonListFooter({ label, avatar, amount }: { label?: string; avatar?: boolean; amount?: boolean }) {
  return (
    <Skeleton label={label}>
      <BoneRows amount={amount} avatar={avatar} count={2} />
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  bone: { backgroundColor: palette.track },
  onAccent: { backgroundColor: 'rgba(255,255,255,0.25)' },
  card: {
    backgroundColor: palette.surface,
    borderColor: palette.border,
    borderRadius: radius.card,
    borderWidth: 1,
  },
  row: { alignItems: 'center', flexDirection: 'row' },
  rowCopy: { flex: 1 },
  divider: { borderBottomColor: palette.border, borderBottomWidth: StyleSheet.hairlineWidth },
});
