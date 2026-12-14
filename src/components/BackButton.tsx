import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { palette, sizes } from '../theme/theme';
import { useScale } from '../theme/useScale';
import { ScalePressable } from '../animations/motion';
import { ChevronLeftIcon } from './icons';

export function BackButton({ onPress }: { onPress: () => void }) {
  const { s } = useScale();
  const { t } = useTranslation();

  return (
    <ScalePressable
      accessibilityLabel={t('common.back')}
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { borderRadius: s(sizes.backButton / 2), height: s(sizes.backButton), width: s(sizes.backButton) },
        pressed && styles.pressed,
      ]}
    >
      <ChevronLeftIcon color={palette.accent} size={s(22)} strokeWidth={2.4} />
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  // Green and gold: a small round green-tint button with a chevron.
  button: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: palette.accentSoft,
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
