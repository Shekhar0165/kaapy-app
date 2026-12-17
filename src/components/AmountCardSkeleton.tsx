import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { Bone, Skeleton } from './Skeleton';

/**
 * An AmountCard (tone due) while its amount loads: the same soft orange card
 * and label, with bones where the amount and its pill will be.
 */
export function AmountCardSkeleton({ label, loadingLabel, accessory }: { label: string; loadingLabel: string; accessory?: ReactNode }) {
  const { s } = useScale();
  const styles = createStyles(s);
  return (
    <View style={styles.card}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {accessory}
      </View>
      <Skeleton label={loadingLabel} style={styles.bones}>
        <Bone height={38} width="55%" />
        <Bone height={22} round={11} width="40%" />
      </Skeleton>
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    // Same card as AmountCard's tone due.
    card: {
      backgroundColor: palette.dueSoft,
      borderColor: '#F6D2AE',
      borderRadius: radius.hero,
      borderWidth: 1,
      gap: s(6),
      marginBottom: s(12),
      padding: s(18),
    },
    labelRow: { alignItems: 'center', flexDirection: 'row', gap: s(8) },
    label: {
      color: palette.text,
      flexShrink: 1,
      ...fonts.semiBold,
      fontSize: s.font(16),
      lineHeight: s.line(22),
    },
    bones: { gap: s(10), marginTop: s(4) },
  });
}
