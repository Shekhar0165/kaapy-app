import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';

import { motion, useReduceMotion } from './motion';

/**
 * A quick 1 → 1.08 → 1 pop when `value` changes after the first render
 * (e.g. a balance after an entry was added). Native driver; off with Reduce motion.
 */
export function usePopOnChange(value: unknown) {
  const reduce = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const previous = useRef(value);

  useEffect(() => {
    if (Object.is(previous.current, value)) return;
    previous.current = value;
    if (reduce) return;
    scale.stopAnimation();
    const animation = Animated.sequence([
      Animated.timing(scale, { duration: motion.quick / 2, easing: motion.easeOut, toValue: 1.08, useNativeDriver: true }),
      Animated.spring(scale, { ...motion.spring, toValue: 1 }),
    ]);
    animation.start();
  }, [value, reduce, scale]);

  return { transform: [{ scale }] };
}

/** Wraps children so they pop briefly whenever `value` changes. */
export function PopOnChange({ value, children, style }: { value: unknown; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const popStyle = usePopOnChange(value);
  return <Animated.View style={[style, popStyle]}>{children}</Animated.View>;
}
