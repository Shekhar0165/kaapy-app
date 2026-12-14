import { ScrollView, StyleSheet, Text } from 'react-native';

import { fonts, palette, radius } from '../theme/theme';
import { ScalePressable } from '../animations/motion';
import { useScale, type Scale } from '../theme/useScale';

/** Green and gold filter chips: rounded pills; the selected one is green on the green tint. */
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
    <ScrollView contentContainerStyle={styles.row} horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
      {labels.map((label, index) => {
        const isOn = index === selected;
        return (
          <ScalePressable
            accessibilityRole="button"
            accessibilityState={{ selected: isOn }}
            key={label}
            onPress={() => onSelect(index)}
            style={({ pressed }) => [styles.chip, isOn && styles.chipOn, pressed && styles.pressed]}
          >
            <Text style={[styles.label, isOn && styles.labelOn]}>{label}</Text>
          </ScalePressable>
        );
      })}
    </ScrollView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    scroll: { flexGrow: 0, marginBottom: s(6) },
    row: { gap: s(8) },
    chip: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.pill,
      borderWidth: 1,
      paddingHorizontal: s(14),
      paddingVertical: s(7),
    },
    chipOn: { backgroundColor: palette.accentSoft, borderColor: palette.accent },
    pressed: { opacity: 0.75 },
    label: { color: palette.text, ...fonts.semiBold, fontSize: s.font(13) },
    labelOn: { color: palette.accent },
  });
}
