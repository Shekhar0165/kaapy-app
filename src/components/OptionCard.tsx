import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { fonts, palette, radius } from '../theme/theme';
import { ScalePressable } from '../animations/motion';
import { useScale, type Scale } from '../theme/useScale';

type Props = {
  title: string;
  description: string;
  icon: ReactNode;
  iconBackground: string;
  onPress: () => void;
  disabled?: boolean;
  /** Shows a spinner in place of the icon. */
  busy?: boolean;
};

/** Large tappable choice card, e.g. "I own a shop" / "I'm a customer". */
export function OptionCard({ title, description, icon, iconBackground, onPress, disabled, busy }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);

  return (
    <ScalePressable
      accessibilityHint={description}
      accessibilityLabel={title}
      accessibilityRole="button"
      accessibilityState={{ busy: Boolean(busy), disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed, disabled && !busy && styles.disabled]}
    >
      <View style={[styles.icon, { backgroundColor: iconBackground }]}>
        {busy ? <ActivityIndicator color={palette.teal} /> : icon}
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
    </ScalePressable>
  );
}

function createStyles(s: Scale) {
  // Design board .card: white, 1px border, radius 16, padding 14; bold title and a 12px muted line.
  return StyleSheet.create({
    card: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      padding: s(14),
    },
    pressed: {
      opacity: 0.7,
    },
    disabled: {
      opacity: 0.5,
    },
    icon: {
      alignItems: 'center',
      borderRadius: s(22),
      height: s(44),
      justifyContent: 'center',
      width: s(44),
    },
    copy: {
      flex: 1,
      gap: s(2),
    },
    title: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(15),
      lineHeight: s.line(21),
    },
    description: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
      lineHeight: s.line(18),
    },
  });
}
