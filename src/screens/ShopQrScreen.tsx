import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../api/errors';
import { fetchShopQr, type ShopQr } from '../api/khataRequests';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScanIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { useShopProfile } from '../hooks/useShopProfile';
import type { ProfileStackParamList } from '../navigation';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

type Props = NativeStackScreenProps<ProfileStackParamList, 'ShopQr'>;

/**
 * The shop's own QR code, shown to a customer at the counter. They scan it in
 * the Kaapy app to ask for a khata; the request then waits on the Customers
 * tab for the owner to accept. The code is the same every time.
 */
export function ShopQrScreen({ navigation }: Props) {
  const { s } = useScale();
  const { width } = useWindowDimensions();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { shopName } = useShopProfile();
  const [qr, setQr] = useState<ShopQr | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setQr(await fetchShopQr());
    } catch (loadError) {
      setError(friendlyErrorMessage(loadError, 'shopQr.loadFailed'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Fits inside the card (20 screen + 15 card padding on each side), like the board's 230px code.
  const qrSize = Math.min(width - s(70), s(260));

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader onBack={navigation.goBack} title={t('shopQr.title')} />
        <Text style={styles.subtitle}>{t('shopQr.subtitle')}</Text>

        <View style={styles.card}>
          {qr ? (
            <View accessibilityLabel={t('shopQr.qrLabel', { shop: shopName })} accessibilityRole="image" accessible>
              <QRCode backgroundColor={palette.surface} color={palette.text} ecl="M" size={qrSize} value={qr.value} />
            </View>
          ) : error ? (
            <View style={[styles.placeholder, { height: qrSize, width: qrSize }]}>
              <Text style={styles.errorText}>{error}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={load} />
            </View>
          ) : (
            <View style={[styles.placeholder, { height: qrSize, width: qrSize }]}>
              <ActivityIndicator accessibilityLabel={t('common.loading')} color={palette.accent} />
            </View>
          )}
          <Text numberOfLines={2} style={styles.shopName}>
            {shopName}
          </Text>
          <Text style={styles.brand}>Kaapy</Text>
        </View>

        <View style={styles.steps}>
          <ScanIcon color={palette.accent} size={s(22)} />
          <Text style={styles.stepsText}>{t('shopQr.howItWorks')}</Text>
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
    subtitle: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginBottom: s(14),
    },
    // Design board .card: the QR sits in a white card, the shop name under it.
    card: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      marginBottom: s(12),
      padding: s(14),
    },
    shopName: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(18),
      lineHeight: s.line(24),
      marginTop: s(12),
      textAlign: 'center',
    },
    placeholder: {
      alignItems: 'center',
      gap: s(12),
      justifyContent: 'center',
    },
    errorText: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      textAlign: 'center',
    },
    brand: {
      color: palette.accent,
      ...fonts.extraBold,
      fontSize: s.font(12),
      letterSpacing: 1,
      marginTop: s(4),
    },
    // Design board .cash: green tint, green border.
    steps: {
      alignItems: 'flex-start',
      backgroundColor: palette.accentSoft,
      borderColor: palette.accent,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      padding: s(13),
    },
    stepsText: {
      color: palette.messageText,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
    },
  });
}
