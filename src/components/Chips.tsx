import { StyleSheet, Text, View } from 'react-native';

import { fonts, palette, radius } from '../theme/theme';
import { ScalePressable } from '../animations/motion';
import { useScale, type Scale } from '../theme/useScale';

/**
 * Green and gold filter chips: rounded pills; the selected one is green on the
 * green tint. They wrap onto a second line instead of scrolling sideways, so no
 * choice is hidden off screen.
 */
export function Chips({
  labels,
  selected,
  onSelect,
}: {
  labels: string[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const { s } = useScale();
  const styles = createStyles(s);
  return (
    <View style={styles.row}>
      {labels.map((label, index) => {
        const isOn = index === selected;
        return (
          <ScalePressable
            accessibilityRole="button"
            accessibilityState={{ selected: isOn }}
            hitSlop={4}
            key={label}
            onPress={() => onSelect(index)}
            style={({ pressed }) => [styles.chip, isOn && styles.chipOn, pressed && styles.pressed]}
          >
            <Text style={[styles.label, isOn && styles.labelOn]}>{label}</Text>
          </ScalePressable>
        );
      })}
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: s(8), marginBottom: s(6) },
    chip: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.pill,
      borderWidth: 1,
      justifyContent: 'center',
      minHeight: s(38),
      paddingHorizontal: s(16),
      paddingVertical: s(8),
    },
    chipOn: { backgroundColor: palette.accentSoft, borderColor: palette.accent },
    pressed: { opacity: 0.75 },
    label: { color: palette.text, ...fonts.semiBold, fontSize: s.font(14) },
    labelOn: { color: palette.accent },
  });
}
