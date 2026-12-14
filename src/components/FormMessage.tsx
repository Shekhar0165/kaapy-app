import { StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { fonts, palette, radius } from '../theme/theme';
import { useScale } from '../theme/useScale';

type Props = {
  message: string;
  tone?: 'error' | 'info';
  style?: StyleProp<ViewStyle>;
};

/** Inline feedback under a form: errors in accent, neutral info in teal. */
export function FormMessage({ message, tone = 'error', style }: Props) {
  const { s } = useScale();
  const isError = tone === 'error';

  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.box,
        {
          backgroundColor: isError ? palette.dangerSoft : palette.tealSoft,
          paddingHorizontal: s(14),
          paddingVertical: s(12),
        },
        style,
      ]}
    >
      <Text
        style={[
          styles.text,
          fonts.semiBold,
          { color: isError ? palette.danger : palette.tealDark, fontSize: s.font(14), lineHeight: s.line(20) },
        ]}
      >
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radius.input,
  },
  text: {},
});
