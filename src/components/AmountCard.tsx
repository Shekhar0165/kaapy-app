import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

/**
 * The one way a screen's main amount is shown, everywhere in the app: a bold
 * label saying whose money it is, then the amount in the colour of its meaning.
 *
 * - due: money owed (to the shop, or by the customer): orange on a soft orange card
 * - good: received, advance, settled, money with Kaapy: green on a soft green card
 * - plain: neither (e.g. a limit): dark text on a white card
 */
export type AmountTone = 'due' | 'good' | 'plain';

type Props = {
  label: string;
  amount: string;
  tone: AmountTone;
  /** Under the amount: a short line, a pill, a button. */
  children?: ReactNode;
  /** Right of the label (e.g. a ? button). */
  accessory?: ReactNode;
  /** Centred (a single person's khata) or left-aligned (a list screen's total). */
  align?: 'center' | 'left';
  style?: StyleProp<ViewStyle>;
};

export function AmountCard({ label, amount, tone, children, accessory, align = 'left', style }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const centred = align === 'center';
  return (
    <View style={[styles.card, styles[tone], centred && styles.centred, style]}>
      <View accessible accessibilityLabel={`${label}: ${amount}`} style={[styles.labelRow, centred && styles.labelRowCentred]}>
        <Text style={[styles.label, centred && styles.textCentred]}>{label}</Text>
        {accessory}
      </View>
      <Text
        adjustsFontSizeToFit
        importantForAccessibility="no"
        numberOfLines={1}
        style={[styles.amount, tone === 'due' ? styles.amountDue : tone === 'good' ? styles.amountGood : styles.amountPlain]}
      >
        {amount}
      </Text>
      {children}
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    card: {
      borderRadius: radius.hero,
      borderWidth: 1,
      gap: s(6),
      marginBottom: s(12),
      padding: s(18),
    },
    due: { backgroundColor: palette.dueSoft, borderColor: '#F6D2AE' },
    good: { backgroundColor: palette.tealSoft, borderColor: '#BFE0D1' },
    plain: { backgroundColor: palette.surface, borderColor: palette.border },
    centred: { alignItems: 'center' },
    labelRow: { alignItems: 'center', flexDirection: 'row', gap: s(8) },
    labelRowCentred: { justifyContent: 'center' },
    label: {
      color: palette.text,
      flexShrink: 1,
      ...fonts.semiBold,
      fontSize: s.font(16),
      lineHeight: s.line(22),
    },
    textCentred: { textAlign: 'center' },
    amount: {
      ...fonts.extraBold,
      fontSize: s.font(38),
      lineHeight: s.line(46),
    },
    amountDue: { color: palette.dueDeep },
    amountGood: { color: palette.tealDark },
    amountPlain: { color: palette.text },
  });
}
