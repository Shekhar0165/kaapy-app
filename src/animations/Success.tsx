import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { CheckIcon } from '../components/icons';
import { fonts, palette, radius } from '../theme/theme';
import { useScale } from '../theme/useScale';
import { motion, useReduceMotion } from './motion';

type Celebration = {
  title: string;
  /** Formatted amount shown big under the tick, e.g. "₹1,200". */
  amount?: string;
  /** Amount colour: 'due' for money given on credit, 'good' (green) for money received. */
  tone?: 'good' | 'due';
  /** One short line under the amount, e.g. "₹60 added to your Kaapy wallet". */
  note?: string;
};

type SuccessContextValue = { celebrate: (celebration: Celebration) => void };

const SuccessContext = createContext<SuccessContextValue | null>(null);

/** How long the card stays fully visible. Short: it must never slow the owner down. */
const HOLD_MS = 900;

/**
 * App-wide success moment: a card pops in with a green tick that draws itself,
 * rings ripple out, then it fades away on its own. It never blocks touches.
 */
export function SuccessProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<(Celebration & { key: number }) | null>(null);

  const celebrate = useCallback((celebration: Celebration) => {
    AccessibilityInfo.announceForAccessibility(
      [celebration.title, celebration.amount, celebration.note].filter(Boolean).join(', '),
    );
    setCurrent({ ...celebration, key: Date.now() });
  }, []);

  const value = useMemo(() => ({ celebrate }), [celebrate]);

  return (
    <SuccessContext.Provider value={value}>
      {children}
      {current ? <SuccessOverlay celebration={current} key={current.key} onDone={() => setCurrent(null)} /> : null}
    </SuccessContext.Provider>
  );
}

/** `celebrate({ title, amount, tone })`; a no-op outside the provider (tests, previews). */
export function useSuccess(): SuccessContextValue {
  return useContext(SuccessContext) ?? NOOP;
}
const NOOP: SuccessContextValue = { celebrate: () => undefined };

function SuccessOverlay({ celebration, onDone }: { celebration: Celebration; onDone: () => void }) {
  const { s } = useScale();
  const reduce = useReduceMotion();
  const card = useRef(new Animated.Value(0)).current;
  const tick = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const show = reduce
      ? Animated.timing(card, { duration: 1, toValue: 1, useNativeDriver: true })
      : Animated.parallel([
          Animated.spring(card, { ...motion.spring, damping: 12, toValue: 1 }),
          Animated.sequence([
            Animated.delay(120),
            Animated.spring(tick, { ...motion.spring, damping: 9, stiffness: 220, toValue: 1 }),
          ]),
          Animated.sequence([
            Animated.delay(160),
            Animated.timing(ring, { duration: 700, easing: Easing.out(Easing.quad), toValue: 1, useNativeDriver: true }),
          ]),
        ]);
    const sequence = Animated.sequence([
      show,
      Animated.delay(HOLD_MS),
      Animated.timing(card, { duration: 220, easing: Easing.in(Easing.quad), toValue: 0, useNativeDriver: true }),
    ]);
    if (reduce) tick.setValue(1);
    sequence.start(({ finished }) => {
      if (finished) onDone();
    });
    return () => sequence.stop();
  }, [card, onDone, reduce, ring, tick]);

  const amountColor = celebration.tone === 'due' ? palette.due : palette.accent;
  const circle = s(64);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: card.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }) }]} />
      <View style={styles.center}>
        <Animated.View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.card,
            { gap: s(8), minWidth: s(220), paddingHorizontal: s(28), paddingVertical: s(24) },
            {
              opacity: card,
              transform: [{ scale: card.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
            },
          ]}
        >
          <View style={[styles.iconBox, { height: circle, width: circle }]}>
            <Animated.View
              style={[
                styles.ring,
                { borderRadius: circle / 2, height: circle, width: circle },
                {
                  opacity: ring.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.6, 0] }),
                  transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }],
                },
              ]}
            />
            <Animated.View
              style={[
                styles.circle,
                { borderRadius: circle / 2, height: circle, width: circle },
                { transform: [{ scale: tick.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] },
              ]}
            >
              <Animated.View style={{ opacity: tick, transform: [{ rotate: tick.interpolate({ inputRange: [0, 1], outputRange: ['-25deg', '0deg'] }) }] }}>
                <CheckIcon color={palette.onAccent} size={s(32)} strokeWidth={3} />
              </Animated.View>
            </Animated.View>
          </View>
          <Text style={[styles.title, fonts.bold, { fontSize: s.font(17), marginTop: s(6) }]}>{celebration.title}</Text>
          {celebration.amount ? (
            <Text style={[fonts.extraBold, { color: amountColor, fontSize: s.font(28) }]}>{celebration.amount}</Text>
          ) : null}
          {celebration.note ? (
            <Text style={[styles.title, fonts.semiBold, { fontSize: s.font(13), marginTop: s(4) }]}>{celebration.note}</Text>
          ) : null}
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(27,42,34,0.18)' },
  center: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  card: {
    alignItems: 'center',
    backgroundColor: palette.surface,
    borderRadius: radius.hero,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { height: 8, width: 0 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
  },
  ring: { borderColor: palette.gold, borderWidth: 3, position: 'absolute' },
  iconBox: { alignItems: 'center', justifyContent: 'center' },
  circle: { alignItems: 'center', backgroundColor: palette.accent, justifyContent: 'center' },
  title: { color: palette.text, textAlign: 'center' },
});
