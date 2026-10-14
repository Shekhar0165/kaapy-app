import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '../components/Avatar';
import { GlobeIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { SmsPreview } from '../components/SmsPreview';
import { useLanguage } from '../i18n/useLanguage';
import type { RootStackParamList } from '../navigation';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'Welcome'>;

export function WelcomeScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { language } = useLanguage();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.brandRow}>
          <View style={styles.brandMark}>
            <Text style={styles.brandMarkText}>K</Text>
          </View>
          <Text style={styles.brandName}>{t('welcome.brand')}</Text>
          <View style={styles.flex} />
          <Pressable
            accessibilityLabel={t('welcome.languageChip', { language: language.nativeName })}
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => navigation.navigate('LanguagePicker')}
            style={({ pressed }) => [styles.languageChip, pressed && styles.pressed]}
          >
            <GlobeIcon color={palette.text} size={s(16)} />
            <Text numberOfLines={1} style={styles.languageChipText}>
              {language.nativeName}
            </Text>
          </Pressable>
        </View>

        {/* Illustration: an entry and the SMS the customer receives for it */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.example}>
          <View style={styles.entryCard}>
            <Avatar fontSize={18} name={t('welcome.demoName')} size={44} />
            <View style={styles.entryCopy}>
              <Text style={styles.entryName}>{t('welcome.demoName')}</Text>
              <Text style={styles.entryNote}>{t('welcome.demoNote')}</Text>
            </View>
            <View style={styles.entryAmountColumn}>
              <Text style={styles.entryAmount}>₹1,200</Text>
              <Text style={styles.entryNote}>{t('welcome.demoGave')}</Text>
            </View>
          </View>
          <SmsPreview
            label={t('welcome.demoSmsLabel')}
            message={t('welcome.demoSms')}
            style={styles.smsPreview}
          />
        </View>

        <Text accessibilityRole="header" style={styles.title}>
          {t('welcome.title')}
        </Text>
        <Text style={styles.subtitle}>
          {t('welcome.subtitle')}
        </Text>

        <View style={styles.spacer} />

        <View style={styles.actions}>
          <PrimaryButton label={t('welcome.createAccount')} onPress={() => navigation.navigate('Register')} />
          <SecondaryButton
            label={t('welcome.haveAccount')}
            onPress={() => navigation.navigate('Login')}
          />
        </View>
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
      paddingHorizontal: s(24),
      paddingVertical: s(32),
    },
    brandRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(10),
    },
    brandMark: {
      alignItems: 'center',
      backgroundColor: palette.accent,
      borderRadius: radius.sm,
      height: s(40),
      justifyContent: 'center',
      width: s(40),
    },
    brandMarkText: {
      color: palette.onAccent,
      ...fonts.extraBold,
      fontSize: s.font(22),
    },
    flex: {
      flex: 1,
    },
    languageChip: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: s(6),
      maxWidth: '50%',
      minHeight: s(36),
      paddingHorizontal: s(12),
    },
    languageChipText: {
      color: palette.text,
      ...fonts.semiBold,
      flexShrink: 1,
      fontSize: s.font(14),
    },
    pressed: {
      opacity: 0.7,
    },
    brandName: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(22),
    },
    example: {
      gap: s(12),
      marginTop: s(48),
    },
    entryCard: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      padding: s(16),
    },
    entryCopy: {
      flex: 1,
      gap: s(2),
    },
    entryName: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(16),
    },
    entryNote: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    entryAmountColumn: {
      alignItems: 'flex-end',
      gap: s(2),
    },
    entryAmount: {
      color: palette.accent,
      ...fonts.extraBold,
      fontSize: s.font(18),
    },
    smsPreview: {
      borderRadius: 18,
      marginLeft: s(24),
    },
    title: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(32),
      letterSpacing: -0.5,
      lineHeight: s.line(37),
      marginTop: s(36),
    },
    subtitle: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(16),
      lineHeight: s.line(24),
      marginTop: s(12),
    },
    spacer: {
      flex: 1,
      minHeight: s(24),
    },
    actions: {
      gap: s(12),
    },
  });
}
