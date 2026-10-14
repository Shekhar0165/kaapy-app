import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fonts, palette, radius, sizes } from '../theme/theme';
import { useScale } from '../theme/useScale';
import { CheckIcon } from './icons';

const VISIBLE_MS = 2600;

type ToastContextValue = { showToast: (message: string) => void };

const ToastContext = createContext<ToastContextValue | null>(null);

/** Small confirmation banner that floats above the tab bar, e.g. "Address saved". */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (text: string) => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setMessage(text);
      AccessibilityInfo.announceForAccessibility(text);
      Animated.timing(opacity, { duration: 160, toValue: 1, useNativeDriver: true }).start();
      hideTimer.current = setTimeout(() => {
        Animated.timing(opacity, { duration: 200, toValue: 0, useNativeDriver: true }).start(() =>
          setMessage(null),
        );
      }, VISIBLE_MS);
    },
    [opacity],
  );

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    [],
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {message ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.wrapper,
            { bottom: insets.bottom + s(sizes.tabBarHeight + 16), opacity },
          ]}
        >
          <View style={[styles.toast, { gap: s(8), paddingHorizontal: s(16), paddingVertical: s(12) }]}>
            <CheckIcon color={palette.onAccent} size={s(16)} strokeWidth={3} />
            <Text style={[styles.text, fonts.semiBold, { fontSize: s.font(15) }]}>{message}</Text>
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return context;
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
  },
  toast: {
    alignItems: 'center',
    backgroundColor: palette.text,
    borderRadius: radius.input,
    flexDirection: 'row',
    maxWidth: '90%',
  },
  text: {
    color: palette.onAccent,
    flexShrink: 1,
  },
});
