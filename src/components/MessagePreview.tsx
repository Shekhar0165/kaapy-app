import { StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { MessageIcon } from './icons';

type Props = {
  /** Small green heading, e.g. "Email to Ramesh, sent instantly". */
  label: string;
  message: string;
  style?: StyleProp<ViewStyle>;
};

export function MessagePreview({ label, message, style }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);

  return (
    <View style={[styles.card, style]}>
      <View style={styles.header}>
        <MessageIcon color={palette.accent} size={s(16)} />
        <Text style={styles.label}>{label}</Text>
      </View>
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

function createStyles(s: Scale) {
  // Design board .card (the Welcome notification card): white, 1px border, radius 16, padding 14.
  return StyleSheet.create({
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(4),
      padding: s(14),
    },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(6),
    },
    label: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(13),
    },
    message: {
      color: palette.messageText,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
    },
  });
}
