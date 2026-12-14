import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Kaapy motion: short, soft and on the native thread (`useNativeDriver`), so
 * nothing here costs JS frames. Everything turns off when the phone's
 * "Remove animations" / "Reduce motion" setting is on.
 */
export const motion = {
  /** Entrances (screens, cards, rows). */
  enter: 380,
  /** Small state changes (press, toggle). */
  quick: 160,
  /** Gap between staggered items. */
  stagger: 55,
  easeOut: Easing.out(Easing.cubic),
  spring: { damping: 14, mass: 0.8, stiffness: 180, useNativeDriver: true },
} as const;

let reduceMotionNow = false;
AccessibilityInfo.isReduceMotionEnabled?.()
  .then((value) => {
    reduceMotionNow = Boolean(value);
  })
  .catch(() => undefined);

/** True when the person asked the phone for less motion. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(reduceMotionNow);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((value) => {
        reduceMotionNow = Boolean(value);
        if (active) setReduce(Boolean(value));
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (value: boolean) => {
      reduceMotionNow = value;
      setReduce(value);
    });
    return () => {
      active = false;
      subscription?.remove?.();
    };
  }, []);
  return reduce;
}

type FadeInProps = {
  children: ReactNode;
  /** ms before it starts (use index * motion.stagger for lists). */
  delay?: number;
  /** Rise from below (default), grow from slightly smaller, or only fade. */
  from?: 'bottom' | 'scale' | 'none';
  /** Distance to rise, in px. */
  distance?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  /** Group the children for screen readers (read as one block). */
  accessible?: boolean;
};

/** Fades (and gently rises or grows) its children in once, when it mounts. */
export function FadeIn({ accessible, children, delay = 0, from = 'bottom', distance = 14, duration = motion.enter, style }: FadeInProps) {
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(reduce ? 1 : 0)).current;

  useEffect(() => {
    if (reduce) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      delay,
      duration,
      easing: motion.easeOut,
      toValue: 1,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
    // Runs once on mount: later prop changes must not replay the entrance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const transform =
    from === 'bottom'
      ? [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }]
      : from === 'scale'
        ? [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }]
        : [];

  return (
    <Animated.View accessible={accessible} style={[style, { opacity: progress, transform }]}>
      {children}
    </Animated.View>
  );
}

/**
 * Press feedback for anything tappable: a quick spring down to `to` while the
 * finger is on it, and back. Spread `handlers` on the Pressable and put
 * `style` (a transform) on an Animated view around or as it.
 */
export function usePressScale(to = 0.96) {
  const reduce = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const animateTo = (value: number) => {
    if (reduce) return;
    Animated.spring(scale, { ...motion.spring, toValue: value }).start();
  };
  return {
    handlers: {
      onPressIn: () => animateTo(to),
      onPressOut: () => animateTo(1),
    },
    style: { transform: [{ scale }] },
  };
}

type PressableStyle = StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A Pressable that springs down slightly while pressed (Kaapy's tap feedback).
 * Same props as Pressable; `style` may still be a function of `{ pressed }`.
 */
export function ScalePressable({
  style,
  scaleTo = 0.96,
  onPressIn,
  onPressOut,
  ...props
}: Omit<PressableProps, 'style'> & { style?: PressableStyle; scaleTo?: number }) {
  const [pressed, setPressed] = useState(false);
  const press = usePressScale(scaleTo);
  const resolved = typeof style === 'function' ? style({ pressed }) : style;
  return (
    <AnimatedPressable
      {...props}
      onPressIn={(event) => {
        setPressed(true);
        press.handlers.onPressIn();
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        press.handlers.onPressOut();
        onPressOut?.(event);
      }}
      style={[resolved, press.style]}
    />
  );
}
