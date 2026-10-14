import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { BackButton } from '../components/BackButton';
import licenses from '../config/licenses.json';
import type { ProfileStackParamList } from '../navigation';
import { fontFor, fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<ProfileStackParamList, 'Licenses'>;

/** Open source packages in the app and their licenses (generated: npm run about:generate). */
export function LicensesScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <FlatList
        contentContainerStyle={styles.content}
        data={licenses}
        initialNumToRender={30}
        keyExtractor={(item) => `${item.name}@${item.version}`}
        ListHeaderComponent={
          <View style={styles.header}>
            <BackButton onPress={navigation.goBack} />
            <Text accessibilityRole="header" style={styles.title}>
              {t('settings.about.licenses')}
            </Text>
            <Text style={styles.subtitle}>{t('licenses.intro', { count: licenses.length })}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View accessible style={styles.row}>
            {/* Package names and license ids are technical words: always Latin. */}
            <Text style={[styles.name, fontFor('en', 'semiBold')]}>{item.name}</Text>
            <Text style={[styles.meta, fontFor('en', 'regular')]}>{`${item.version} · ${item.license}`}</Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { paddingBottom: s(32), paddingHorizontal: s(20), paddingTop: s(16) },
    header: { gap: s(8), marginBottom: s(12) },
    title: { color: palette.text, ...fonts.extraBold, fontSize: s.font(26), lineHeight: s.line(34) },
    subtitle: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(20) },
    row: { borderBottomColor: palette.border, borderBottomWidth: 1, gap: s(2), paddingVertical: s(10) },
    name: { color: palette.text, fontSize: s.font(15) },
    meta: { color: palette.muted, fontSize: s.font(13) },
  });
}
