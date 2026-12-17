import { StyleSheet, Text } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';

import { fonts, palette } from '../theme/theme';
import { useScale } from '../theme/useScale';

/** A list heading, e.g. "Entries": sentence case (Indic scripts have no capitals), 14px bold. */
export function SectionLabel({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const { s } = useScale();

  return (
    <Text accessibilityRole="header" style={[styles.label, fonts.bold, { fontSize: s.font(14) }, style]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  label: {
    color: palette.muted,
  },
});
