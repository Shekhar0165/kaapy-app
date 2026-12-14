import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { updateShopSettings } from '../api/shop';
import { LanguageGrid } from '../components/LanguageGrid';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenHeader } from '../components/ScreenHeader';
import { useToast } from '../components/Toast';
import { applyLanguage, useLanguage } from '../i18n/useLanguage';
import { useOptionalShop } from '../shop/ShopProvider';
import { fontFor, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

/**
 * First screen of a fresh install (before the permissions intro and Welcome).
 * The phone's language is preselected; tapping a card switches this screen's
 * text at once. Continue saves the language and that it was chosen.
 */
export function LanguageSelectScreen({ onDone }: { onDone: () => void }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { code } = useLanguage();
  const [isSaving, setIsSaving] = useState(false);

  async function handleContinue() {
    setIsSaving(true);
    await applyLanguage(code, { chosen: true });
    onDone();
  }

  // Always two languages in the title: the selected one, plus Hindi (or English when Hindi is selected).
  const secondLine = code === 'hi' ? 'Choose your language' : 'अपनी भाषा चुनें';
  const secondLanguage = code === 'hi' ? 'en' : 'hi';

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          right={
            <View style={styles.brandRow}>
              <View style={styles.brandMark}>
                <Text style={styles.brandMarkText}>K</Text>
              </View>
              <Text style={styles.brandName}>Kaapy</Text>
            </View>
          }
          title={t('language.choose')}
        />
        {secondLine !== t('language.choose') ? (
          <Text style={[styles.secondTitle, fontFor(secondLanguage, 'regular')]}>{secondLine}</Text>
        ) : null}

        <LanguageGrid onSelect={(next) => applyLanguage(next, { chosen: false })} selected={code} />

        <View style={styles.spacer} />
        <PrimaryButton disabled={isSaving} label={t('common.continue')} onPress={handleContinue} />
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * The same list as a screen, from the Welcome chip (logged out) or Settings
 * (logged in). A tap applies and saves the language right away; when logged
 * in the shop's language on the server follows, so messages use it.
 */
export function LanguagePickerScreen({ navigation }: { navigation: { goBack: () => void } }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { code } = useLanguage();
  const shopContext = useOptionalShop();
  const { showToast } = useToast();

  async function choose(next: string) {
    await applyLanguage(next, { chosen: true });
    if (shopContext?.shop) {
      try {
        shopContext.setShop(await updateShopSettings({ language: next }));
      } catch {
        // The app language changed anyway; the server copy updates next time.
        showToast(t('language.serverFailed'));
      }
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader onBack={navigation.goBack} title={t('language.title')} />
        <LanguageGrid onSelect={choose} selected={code} />
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    content: {
      flexGrow: 1,
      paddingBottom: s(26),
      paddingHorizontal: s(20),
      paddingTop: s(4),
    },
    brandRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(8),
    },
    brandMark: {
      alignItems: 'center',
      backgroundColor: palette.accent,
      borderRadius: s(8),
      height: s(28),
      justifyContent: 'center',
      width: s(28),
    },
    brandMarkText: {
      color: palette.onAccent,
      ...fontFor('en', 'extraBold'),
      fontSize: s.font(16),
    },
    brandName: {
      color: palette.text,
      ...fontFor('en', 'bold'),
      fontSize: s.font(16),
    },
    // Design board .pp: 14px muted, line height 21, 14 below.
    secondTitle: {
      color: palette.muted,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginBottom: s(14),
    },
    spacer: {
      flex: 1,
      minHeight: s(24),
    },
  });
}
