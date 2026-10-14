import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';

import { fonts, palette, radius, sizes } from '../theme/theme';
import { useScale } from '../theme/useScale';

type Props = Omit<PressableProps, 'style'> & {
  label: string;
  icon?: ReactNode;
  /** Label size; 17 for plain buttons, 16 next to an icon. */
  fontSize?: number;
  style?: StyleProp<ViewStyle>;
};

export function SecondaryButton({ label, icon, fontSize = 17, style, disabled, ...props }: Props) {
  const { s } = useScale();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      {...props}
      style={({ pressed }) => [
        styles.button,
        { gap: s(10), minHeight: s(sizes.buttonHeight), paddingHorizontal: s(16), paddingVertical: s(8) },
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {icon}
      <Text style={[styles.text, fonts.bold, { fontSize: s.font(fontSize), lineHeight: s.line(fontSize + 5) }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: palette.surface,
    borderColor: palette.border,
    borderRadius: radius.button,
    borderWidth: 1.5,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  text: {
    color: palette.text,
    flexShrink: 1,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.6,
  },
});
