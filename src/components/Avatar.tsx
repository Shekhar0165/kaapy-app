import { StyleSheet, Text, View } from 'react-native';

import { fonts, palette } from '../theme/theme';
import { useScale } from '../theme/useScale';
import { initialOf } from '../utils/grapheme';

/** accent / teal: green letter on the green tint (design .av); solid: white letter on the brand green (the shop's own avatar). */
export type AvatarTone = 'accent' | 'teal' | 'solid';

const TONES: Record<AvatarTone, { background: string; color: string }> = {
  accent: { background: palette.accentSoft, color: palette.accent },
  teal: { background: palette.tealSoft, color: palette.teal },
  solid: { background: palette.accent, color: palette.onAccent },
};

type Props = {
  name: string;
  tone?: AvatarTone;
  size?: number;
  fontSize?: number;
};

export function Avatar({ name, tone = 'accent', size = 40, fontSize = 18 }: Props) {
  const { s } = useScale();
  const colors = TONES[tone];
  const scaledSize = s(size);

  return (
    <View
      style={[
        styles.circle,
        {
          backgroundColor: colors.background,
          borderRadius: scaledSize / 2,
          height: scaledSize,
          width: scaledSize,
        },
      ]}
    >
      <Text
        adjustsFontSizeToFit
        numberOfLines={1}
        style={[styles.letter, fonts.bold, { color: colors.color, fontSize: s.font(fontSize) }]}
      >
        {initialOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    flexShrink: 0,
    justifyContent: 'center',
  },
  letter: {
    textAlign: 'center',
  },
});
