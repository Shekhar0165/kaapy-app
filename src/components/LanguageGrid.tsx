import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ENABLED_LANGUAGES, type Language } from '../i18n/languages';
import { fontFor, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { ScalePressable } from '../animations/motion';
import { CheckIcon } from './icons';

type Props = {
  selected: string;
  onSelect: (code: string) => void;
};

/**
 * Two columns of language cards: the name in its own script (large, in that
 * script's font) and the English name small and muted. Only enabled (Tier 1)
 * languages are listed.
 */
export function LanguageGrid({ selected, onSelect }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();

  return (
    <View accessibilityRole="radiogroup" style={styles.grid}>
      {ENABLED_LANGUAGES.map((language: Language) => {
        const isSelected = language.code === selected;
        return (
          <ScalePressable
            key={language.code}
            accessibilityLabel={
              language.code === 'en'
                ? language.englishName
                : t('language.cardA11y', { english: language.englishName, native: language.nativeName })
            }
            accessibilityLanguage={language.locale}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, selected: isSelected }}
            onPress={() => onSelect(language.code)}
            style={({ pressed }) => [styles.card, isSelected && styles.cardSelected, pressed && styles.pressed]}
          >
            <View style={styles.copy}>
              <Text style={[styles.native, isSelected && styles.nativeSelected, fontFor(language.code, 'semiBold')]}>
                {language.nativeName}
              </Text>
              <Text style={[styles.english, fontFor('en', 'regular')]}>{language.englishName}</Text>
            </View>
            {isSelected ? (
              <View style={styles.check}>
                <CheckIcon color={palette.onAccent} size={s(14)} strokeWidth={3} />
              </View>
            ) : null}
          </ScalePressable>
        );
      })}
    </View>
  );
}

function createStyles(s: Scale) {
  // Design board .lg: two columns, gap 10; cards radius 12, padding 14; the
  // selected card has a 2px green border, green tint and green text.
  return StyleSheet.create({
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: s(10),
    },
    card: {
      alignItems: 'flex-start',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1,
      flexBasis: '46%',
      flexDirection: 'row',
      flexGrow: 1,
      padding: s(14),
    },
    cardSelected: {
      backgroundColor: palette.accentSoft,
      borderColor: palette.accent,
      borderWidth: 2,
      // Keeps the text in place when the border thickens.
      padding: s(14) - 1,
    },
    pressed: {
      opacity: 0.75,
    },
    copy: {
      flex: 1,
      gap: s(2),
    },
    native: {
      color: palette.text,
      fontSize: s.font(16),
      lineHeight: s.font(24),
    },
    nativeSelected: {
      color: palette.accent,
    },
    english: {
      color: palette.muted,
      fontSize: s.font(12),
    },
    check: {
      alignItems: 'center',
      backgroundColor: palette.accent,
      borderRadius: s(10),
      height: s(20),
      justifyContent: 'center',
      width: s(20),
    },
  });
}
