import { useEffect, useRef } from 'react';
import { Animated, Easing, Image } from 'react-native';

import { useScale } from '../theme/useScale';
import { useReduceMotion } from './motion';

/** The app logo: white K and wallet on the green tile. */
export function BrandMark({ size = 72 }: { size?: number }) {
  const { s } = useScale();
  const box = s(size);
  return (
    <Image
      accessibilityIgnoresInvertColors
      fadeDuration={0}
      source={require('../assets/logo.png')}
      style={{ height: box, width: box }}
    />
  );
}

/** Animated stand-in for a plain spinner while the app loads its data. */
export function BrandLoader() {
  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { duration: 650, easing: Easing.inOut(Easing.sin), toValue: 1, useNativeDriver: true }),
        Animated.timing(pulse, { duration: 650, easing: Easing.inOut(Easing.sin), toValue: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduce]);
  return (
    <Animated.View
      style={{
        opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }),
        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.04] }) }],
      }}
    >
      <BrandMark size={64} />
    </Animated.View>
  );
}
