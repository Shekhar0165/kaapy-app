import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '../components/Avatar';
import { GlobeIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { MessagePreview } from '../components/MessagePreview';
import { useLanguage } from '../i18n/useLanguage';
import type { RootStackParamList } from '../navigation';
import { fonts, palette, radius } from '../theme/theme';
import { FadeIn, motion, ScalePressable } from '../animations/motion';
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
        <View style={styles.topRow}>
          <ScalePressable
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
          </ScalePressable>
        </View>

        {/* Design board "Welcome": big centred brand, tagline, then the example card. */}
        {/* Entrance: the mark pops, the name and words rise, the example slides up, then the buttons. */}
        <FadeIn duration={520} from="scale">
          <View style={styles.brandMark}>
            <Text style={styles.brandMarkText}>K</Text>
          </View>
        </FadeIn>
        <FadeIn delay={motion.stagger * 2}>
          <Text style={styles.brandName}>{t('welcome.brand')}</Text>
        </FadeIn>
        <FadeIn delay={motion.stagger * 3}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('welcome.title')}
          </Text>
          <Text style={styles.subtitle}>
            {t('welcome.subtitle')}
          </Text>
        </FadeIn>

        {/* Illustration: an entry and the email the customer receives for it */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.example}>
          <FadeIn delay={motion.stagger * 5} distance={24}>
          <View style={styles.entryCard}>
            <Avatar name={t('welcome.demoName')} />
            <View style={styles.entryCopy}>
              <Text style={styles.entryName}>{t('welcome.demoName')}</Text>
              <Text style={styles.entryNote}>{t('welcome.demoNote')}</Text>
            </View>
            <View style={styles.entryAmountColumn}>
              <Text style={styles.entryAmount}>₹1,200</Text>
              <Text style={styles.entryNote}>{t('welcome.demoGave')}</Text>
            </View>
          </View>
          </FadeIn>
          <FadeIn delay={motion.stagger * 7} distance={24}>
            <MessagePreview
              label={t('welcome.demoMessageLabel')}
              message={t('welcome.demoMessage')}
              style={styles.messagePreview}
            />
          </FadeIn>
        </View>

        <View style={styles.spacer} />

        <FadeIn delay={motion.stagger * 9} distance={20} style={styles.actions}>
          {/* For shops and customers alike: the next screen asks which account. */}
          <PrimaryButton
            label={t('welcome.createAccount')}
            onPress={() => navigation.navigate('RoleSelect', { intent: 'signup' })}
            style={styles.action}
          />
          <SecondaryButton
            fontSize={16}
            label={t('login.submit')}
            onPress={() => navigation.navigate('RoleSelect', { intent: 'login' })}
            style={styles.action}
          />
        </FadeIn>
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
      paddingTop: s(12),
    },
    topRow: {
      alignItems: 'flex-end',
    },
    languageChip: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.pill,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(6),
      maxWidth: '50%',
      minHeight: s(34),
      paddingHorizontal: s(14),
    },
    languageChipText: {
      color: palette.text,
      ...fonts.semiBold,
      flexShrink: 1,
      fontSize: s.font(13),
    },
    pressed: {
      opacity: 0.7,
    },
    brandMark: {
      alignItems: 'center',
      alignSelf: 'center',
      backgroundColor: palette.accent,
      borderRadius: radius.hero,
      height: s(72),
      justifyContent: 'center',
      marginTop: s(36),
      width: s(72),
    },
    brandMarkText: {
      color: palette.onAccent,
      ...fonts.extraBold,
      fontSize: s.font(38),
    },
    brandName: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(44),
      lineHeight: s.line(52),
      marginTop: s(16),
      textAlign: 'center',
    },
    title: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(20),
      lineHeight: s.line(26),
      marginTop: s(8),
      textAlign: 'center',
    },
    // Design board .pp, centred.
    subtitle: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginTop: s(6),
      textAlign: 'center',
    },
    example: {
      gap: s(10),
      marginTop: s(30),
    },
    entryCard: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      padding: s(14),
    },
    entryCopy: {
      flex: 1,
      gap: s(2),
    },
    entryName: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
    },
    entryNote: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
    },
    entryAmountColumn: {
      alignItems: 'flex-end',
      gap: s(2),
    },
    entryAmount: {
      color: palette.due,
      ...fonts.bold,
      fontSize: s.font(15),
    },
    messagePreview: {
      marginLeft: s(24),
    },
    spacer: {
      flex: 1,
      minHeight: s(24),
    },
    // Design board .ft: two buttons side by side, gap 10.
    actions: {
      flexDirection: 'row',
      gap: s(10),
    },
    action: {
      flex: 1,
    },
  });
}
