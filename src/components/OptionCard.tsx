import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { fonts, palette, radius } from '../theme/theme';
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

/** Large tappable choice card, e.g. "Choose from contacts" / "Enter manually". */
export function OptionCard({ title, description, icon, iconBackground, onPress, disabled, busy }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);

  return (
    <Pressable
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
    </Pressable>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    card: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(14),
      minHeight: s(88),
      padding: s(18),
    },
    pressed: {
      opacity: 0.7,
    },
    disabled: {
      opacity: 0.5,
    },
    icon: {
      alignItems: 'center',
      borderRadius: s(24),
      height: s(48),
      justifyContent: 'center',
      width: s(48),
    },
    copy: {
      flex: 1,
      gap: s(4),
    },
    title: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(17),
    },
    description: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(20),
    },
  });
}
