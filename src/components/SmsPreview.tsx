import { StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { MessageIcon } from './icons';

type Props = {
  /** Small teal heading, e.g. "Ramesh will get this SMS". */
  label: string;
  message: string;
  style?: StyleProp<ViewStyle>;
};

export function SmsPreview({ label, message, style }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);

  return (
    <View style={[styles.card, style]}>
      <View style={styles.header}>
        <MessageIcon color={palette.teal} size={s(16)} />
        <Text style={styles.label}>{label}</Text>
      </View>
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    card: {
      backgroundColor: palette.tealSoft,
      borderRadius: 16,
      gap: s(6),
      paddingHorizontal: s(16),
      paddingVertical: s(14),
    },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(6),
    },
    label: {
      color: palette.teal,
      ...fonts.bold,
      fontSize: s.font(12),
    },
    message: {
      color: palette.smsText,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(20),
    },
  });
}
