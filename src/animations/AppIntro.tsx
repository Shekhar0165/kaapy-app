import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { fonts, palette } from '../theme/theme';
import { useScale } from '../theme/useScale';
import { motion, useReduceMotion } from './motion';

/** The round gold "K" mark. */
export function BrandMark({ size = 72 }: { size?: number }) {
  const { s } = useScale();
  const box = s(size);
  return (
    <View style={[styles.mark, { borderRadius: box * 0.3, height: box, width: box }]}>
      <Text style={[styles.markText, fonts.extraBold, { fontSize: box * 0.52 }]}>K</Text>
    </View>
  );
}

/**
 * Cold-start moment, drawn over the first screen: the K mark pops in on brand
 * green, the name slides up, gold dots fill, then the whole layer lifts away
 * (about 1.3 s, all on the native thread). Skipped when the phone asks for
 * reduced motion. It never takes touches.
 */
export function AppIntro() {
  const { s } = useScale();
  const reduce = useReduceMotion();
  const [visible, setVisible] = useState(true);
  const mark = useRef(new Animated.Value(0)).current;
  const word = useRef(new Animated.Value(0)).current;
  const exit = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) {
      setVisible(false);
      return;
    }
    const run = Animated.sequence([
      Animated.spring(mark, { ...motion.spring, damping: 11, toValue: 1 }),
      Animated.timing(word, { duration: 320, easing: motion.easeOut, toValue: 1, useNativeDriver: true }),
      Animated.delay(380),
      Animated.timing(exit, { duration: 380, easing: Easing.inOut(Easing.cubic), toValue: 1, useNativeDriver: true }),
    ]);
    run.start(() => setVisible(false));
    return () => run.stop();
  }, [exit, mark, reduce, word]);

  if (!visible) return null;

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.layer,
        {
          opacity: exit.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ scale: exit.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }],
        },
      ]}
    >
      <Animated.View
        style={{
          opacity: mark,
          transform: [
            { scale: mark.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
            { rotate: mark.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '0deg'] }) },
          ],
        }}
      >
        <BrandMark size={88} />
      </Animated.View>
      <Animated.Text
        style={[
          styles.word,
          fonts.extraBold,
          { fontSize: s.font(34), marginTop: s(16) },
          { opacity: word, transform: [{ translateY: word.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] },
        ]}
      >
        Kaapy
      </Animated.Text>
      <View style={[styles.dots, { gap: s(8), marginTop: s(20) }]}>
        {[0, 1, 2].map((index) => (
          <Animated.View
            key={index}
            style={[
              styles.dot,
              { borderRadius: s(4), height: s(8), width: s(8) },
              {
                opacity: word.interpolate({
                  inputRange: [0, 0.3 + index * 0.25, 1],
                  outputRange: [0.25, 0.25, 1],
                  extrapolate: 'clamp',
                }),
              },
            ]}
          />
        ))}
      </View>
    </Animated.View>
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

const styles = StyleSheet.create({
  layer: { alignItems: 'center', backgroundColor: palette.accent, justifyContent: 'center' },
  mark: { alignItems: 'center', backgroundColor: palette.gold, justifyContent: 'center' },
  markText: { color: palette.accentDeep },
  word: { color: palette.onAccent, letterSpacing: -0.5 },
  dots: { flexDirection: 'row' },
  dot: { backgroundColor: palette.gold },
});
