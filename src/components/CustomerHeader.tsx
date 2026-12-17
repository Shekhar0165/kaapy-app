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

/** Green and gold top bar for one customer: round back button, avatar, name (20px bold) and muted lines under it. */
export function CustomerHeader({ name, subtitle, detail, tone, onBack }: Props) {
  const { s } = useScale();
  const subStyle = [styles.subtitle, fonts.regular, { fontSize: s.font(13), lineHeight: s.line(16) }];

  return (
    <View style={[styles.row, { gap: s(10), minHeight: s(46), paddingBottom: s(12), paddingTop: s(8) }]}>
      <BackButton onPress={onBack} />
      <Avatar name={name} tone={tone} />
      <View style={styles.copy}>
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.name, fonts.bold, { fontSize: s.font(20), lineHeight: s.line(26) }]}>
          {name}
        </Text>
        <Text numberOfLines={1} style={subStyle}>
          {subtitle}
        </Text>
        {detail ? (
          <Text numberOfLines={1} style={subStyle}>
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
