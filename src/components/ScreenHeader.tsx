import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fonts, palette } from '../theme/theme';
import { useScale } from '../theme/useScale';
import { BackButton } from './BackButton';

/**
 * Green and gold top bar: a round back button (when there is somewhere to go
 * back to) and the screen title on one row, with an optional action on the right.
 */
export function ScreenHeader({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  const { s } = useScale();
  return (
    <View style={[styles.bar, { gap: s(10), minHeight: s(46), paddingBottom: s(12), paddingTop: s(8) }]}>
      {onBack ? <BackButton onPress={onBack} /> : null}
      <Text
        accessibilityRole="header"
        numberOfLines={2}
        style={[styles.title, fonts.bold, { fontSize: s.font(20), lineHeight: s.line(26) }]}
      >
        {title}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  title: {
    color: palette.text,
    flex: 1,
  },
});
