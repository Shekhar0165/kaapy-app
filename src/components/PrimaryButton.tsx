import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';

import { fonts, palette, radius, sizes } from '../theme/theme';
import { ScalePressable } from '../animations/motion';
import { useScale } from '../theme/useScale';

type Props = Omit<PressableProps, 'style'> & {
  label: string;
  /** Background colour; defaults to the brand green. Pass palette.gold (with textColor onGold) for the highlight button. */
  color?: string;
  /** Label colour; white by default. */
  textColor?: string;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function PrimaryButton({ label, color = palette.accent, textColor, icon, style, disabled, ...props }: Props) {
  const { s } = useScale();

  return (
    <ScalePressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      {...props}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: color, gap: s(8), minHeight: s(sizes.buttonHeight), paddingHorizontal: s(16), paddingVertical: s(8) },
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {icon}
      <Text style={[styles.text, textColor ? { color: textColor } : null, fonts.bold, { fontSize: s.font(16), lineHeight: s.line(21) }]}>{label}</Text>
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: radius.button,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  text: {
    color: palette.onAccent,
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
