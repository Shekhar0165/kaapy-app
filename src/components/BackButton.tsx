import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { palette, sizes } from '../theme/theme';
import { useScale } from '../theme/useScale';
import { ArrowLeftIcon } from './icons';

export function BackButton({ onPress }: { onPress: () => void }) {
  const { s } = useScale();
  const { t } = useTranslation();

  return (
    <Pressable
      accessibilityLabel={t('common.back')}
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { height: s(sizes.backButton), marginLeft: s(-10), width: s(sizes.backButton) },
        pressed && styles.pressed,
      ]}
    >
      <ArrowLeftIcon color={palette.text} size={s(24)} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
});
