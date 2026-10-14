import { StyleSheet, Text, View } from 'react-native';

import { fonts, palette } from '../theme/theme';
import { useScale } from '../theme/useScale';
import { Avatar, type AvatarTone } from './Avatar';
import { BackButton } from './BackButton';

type Props = {
  name: string;
  subtitle: string;
  /** Optional extra line, e.g. the email. */
  detail?: string | null;
  tone: AvatarTone;
  onBack: () => void;
};

/** Back arrow, avatar, customer name and a muted second line. */
export function CustomerHeader({ name, subtitle, detail, tone, onBack }: Props) {
  const { s } = useScale();

  return (
    <View style={[styles.row, { gap: s(8), minHeight: s(56) }]}>
      <BackButton onPress={onBack} />
      <Avatar name={name} tone={tone} />
      <View style={[styles.copy, { gap: s(1) }]}>
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.name, fonts.extraBold, { fontSize: s.font(18), lineHeight: s.line(24) }]}>
          {name}
        </Text>
        <Text numberOfLines={1} style={[styles.subtitle, fonts.regular, { fontSize: s.font(13) }]}>
          {subtitle}
        </Text>
        {detail ? (
          <Text numberOfLines={1} style={[styles.subtitle, fonts.regular, { fontSize: s.font(13) }]}>
            {detail}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  copy: {
    flex: 1,
  },
  name: {
    color: palette.text,
  },
  subtitle: {
    color: palette.muted,
  },
});
