import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { BookIcon, StoreIcon } from '../components/icons';
import { OptionCard } from '../components/OptionCard';
import { ScreenHeader } from '../components/ScreenHeader';
import type { AccountKind, RootStackParamList } from '../navigation/types';
import { isPermissionsIntroDone } from '../services/permissions';
import { fonts, palette } from '../theme/theme';
import { FadeIn, motion } from '../animations/motion';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'RoleSelect'>;

/**
 * After Create account or Log in on Welcome: a shop account or a customer
 * account? They are separate (the same email can have both), so each has its
 * own sign-up and log-in screens. Shops see the permissions intro once first.
 */
export function RoleSelectScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const signup = route.params.intent === 'signup';

  async function choose(kind: AccountKind) {
    if (kind === 'customer') {
      navigation.navigate(signup ? 'CustomerRegister' : 'CustomerLogin');
      return;
    }
    const next = signup ? 'Register' : 'Login';
    if (await isPermissionsIntroDone()) navigation.navigate(next);
    else navigation.navigate('PermissionsIntro', { next });
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          onBack={navigation.goBack}
          right={
            <View style={styles.brandRow}>
              <View style={styles.brandMark}>
                <Text style={styles.brandMarkText}>K</Text>
              </View>
              <Text style={styles.brandName}>{t('welcome.brand')}</Text>
            </View>
          }
          title={signup ? t('role.title') : t('role.loginTitle')}
        />
        <FadeIn delay={motion.stagger}>
          <Text style={styles.subtitle}>{signup ? t('role.signupSubtitle') : t('role.loginSubtitle')}</Text>
        </FadeIn>

        <View style={styles.options}>
          <FadeIn delay={motion.stagger * 2} distance={20}>
          <OptionCard
            description={t('role.shopDescription')}
            icon={<StoreIcon color={palette.accent} size={s(24)} />}
            iconBackground={palette.accentSoft}
            onPress={() => choose('shop')}
            title={t('role.shopTitle')}
          />
          </FadeIn>
          <FadeIn delay={motion.stagger * 4} distance={20}>
          <OptionCard
            description={t('role.customerDescription')}
            icon={<BookIcon color={palette.teal} size={s(24)} />}
            iconBackground={palette.tealSoft}
            onPress={() => choose('customer')}
            title={t('role.customerTitle')}
          />
          </FadeIn>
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
      ...fonts.extraBold,
      fontSize: s.font(16),
    },
    brandName: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(16),
    },
    // Design board .pp: 14px muted, line height 21, 14 below.
    subtitle: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginBottom: s(14),
    },
    options: {
      gap: s(12),
    },
  });
}
