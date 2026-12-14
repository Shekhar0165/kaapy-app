import { StyleSheet, Text } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';

import { fonts, palette } from '../theme/theme';
import { useScale } from '../theme/useScale';

/** Small uppercase list heading, e.g. "ENTRIES" (12px bold muted, like the design's day headers). */
export function SectionLabel({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const { s } = useScale();

  return (
    <Text accessibilityRole="header" style={[styles.label, fonts.bold, { fontSize: s.font(12) }, style]}>
      {children.toUpperCase()}
    </Text>
  );
}

const styles = StyleSheet.create({
  label: {
    color: palette.muted,
    letterSpacing: 0.4,
  },
});
