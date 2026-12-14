import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';

import { fonts, palette, radius, sizes } from '../theme/theme';
import { ScalePressable } from '../animations/motion';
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
    <ScalePressable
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
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    // Green and gold: outlined in the brand green.
    backgroundColor: 'transparent',
    borderColor: palette.accent,
    borderRadius: radius.button,
    borderWidth: 2,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  text: {
    color: palette.accent,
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
