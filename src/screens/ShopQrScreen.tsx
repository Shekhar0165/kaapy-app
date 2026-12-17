import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../api/errors';
import { fetchShopQr, type ShopQr } from '../api/khataRequests';
import { fetchShopKyc } from '../api/kyc';
import { Avatar } from '../components/Avatar';
import { BackButton } from '../components/BackButton';
import { markQrShown } from '../components/GettingStarted';
import { usePopup } from '../components/Popup';
import { CheckIcon, MessageIcon, ScanIcon, ShieldCheckIcon, UserPlusIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { SectionLabel } from '../components/SectionLabel';
import { Bone, Skeleton } from '../components/Skeleton';
import { useShopProfile } from '../hooks/useShopProfile';
import { useOptionalShop } from '../shop/ShopProvider';
import { fonts, palette, radius, sizes } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

// Opened from Home (Add customer, Get started) and from Profile (My shop QR code).
type Props = { navigation: { goBack: () => void } };

/**
 * Loaded on first tap, not at import: react-native-share looks up its native
 * module as soon as it loads, so an app built without it would otherwise fail
 * to load this screen (and the navigator importing it) at all.
 */
function loadShare(): typeof import('react-native-share') {
  return require('react-native-share');
}

/** What react-native-svg's root element offers through QRCode's getRef. */
type SvgImage = { toDataURL?: (callback: (base64: string) => void) => void };

const LOGO = require('../assets/logo.png');

/**
 * The shop's own QR code, shown to a customer at the counter. They scan it in
 * the Kaapy app to ask for a khata; the request then waits on the Customers
 * tab for the owner to accept. The code is the same every time. Opened from
 * the shop's name and avatar at the top of Home, Add customer, and Profile.
 */
export function ShopQrScreen({ navigation }: Props) {
  const { s } = useScale();
  const { width } = useWindowDimensions();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { shopName } = useShopProfile();
  const shop = useOptionalShop()?.shop;
  const shopId = shop?.id;
  const insets = useSafeAreaInsets();
  const [kycVerified, setKycVerified] = useState(false);
  const [qr, setQr] = useState<ShopQr | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const { showPopup } = usePopup();
  const svg = useRef<SvgImage | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setQr(await fetchShopQr());
    } catch (loadError) {
      setError(friendlyErrorMessage(loadError, 'shopQr.loadFailed'));
    }
  }, []);

  /** The QR code as a PNG, to send on WhatsApp or print. */
  function qrImage(): Promise<string> {
    return new Promise((resolve, reject) => {
      const image = svg.current;
      if (!image?.toDataURL) {
        reject(new Error('QR code not drawn yet'));
        return;
      }
      image.toDataURL((base64) => resolve(`data:image/png;base64,${base64}`));
    });
  }

  /** WhatsApp when it's installed (else the share sheet); the share sheet also offers save and print apps. */
  async function share(toWhatsApp: boolean) {
    if (sharing) return;
    setSharing(true);
    try {
      const { default: Share, Social } = loadShare();
      const options = {
        filename: 'kaapy-qr',
        message: t('shopQr.shareMessage', { shop: shopName }),
        type: 'image/png',
        url: await qrImage(),
        useInternalStorage: true,
      };
      if (toWhatsApp) {
        try {
          await Share.shareSingle({ ...options, social: Social.Whatsapp });
          return;
        } catch {
          // WhatsApp isn't installed: fall back to the share sheet.
        }
      }
      await Share.open({ ...options, failOnCancel: false });
    } catch {
      showPopup({ icon: 'alert', primary: { label: t('common.ok') }, title: t('shopQr.shareFailed'), tone: 'danger' });
    } finally {
      setSharing(false);
    }
  }

  useEffect(() => {
    load();
    // A "KYC verified" mark on the card when the shop has done it (nothing shown otherwise).
    fetchShopKyc()
      .then((kyc) => setKycVerified(kyc.status === 'verified'))
      .catch(() => undefined);
  }, [load]);

  // Ticks off "Show your QR code" on Home's Get started list.
  useEffect(() => {
    if (qr && shopId) markQrShown(shopId);
  }, [qr, shopId]);

  // Fits inside the card (20 screen + 20 card padding on each side).
  const qrSize = Math.min(width - s(80), s(250));
  const ownerName = shop?.fullName?.trim() || null;
  const steps = [
    { Icon: ScanIcon, text: t('shopQr.step1') },
    { Icon: UserPlusIcon, text: t('shopQr.step2') },
    { Icon: CheckIcon, text: t('shopQr.step3') },
  ];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      {/* Light status bar icons on the green band; the app's dark ones come back on leaving. */}
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: s(26) + insets.bottom }]}
        style={styles.scroll}
      >
        {/* PhonePe-style: a green band behind the header, the white QR card overlapping it. */}
        <View style={styles.band} />
        <View style={styles.header}>
          <BackButton onPress={navigation.goBack} />
          <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>
            {t('shopQr.title')}
          </Text>
        </View>
        <Text style={styles.subtitle}>{t('shopQr.subtitle')}</Text>

        <View style={styles.card}>
          <View style={styles.avatarRing}>
            <Avatar fontSize={26} name={shopName} size={64} tone="solid" />
          </View>
          <Text numberOfLines={2} style={styles.shopName}>
            {shopName}
          </Text>
          {ownerName ? <Text style={styles.owner}>{ownerName}</Text> : null}
          {kycVerified ? (
            <View style={styles.verified}>
              <ShieldCheckIcon color={palette.accent} size={s(16)} />
              <Text style={styles.verifiedText}>{t('shopQr.verified')}</Text>
            </View>
          ) : null}

          <View style={[styles.qrBox, { height: qrSize, width: qrSize }]}>
            {qr ? (
              <View accessibilityLabel={t('shopQr.qrLabel', { shop: shopName })} accessibilityRole="image" accessible>
                <QRCode
                  backgroundColor={palette.surface}
                  color={palette.text}
                  ecl="H"
                  getRef={(ref) => {
                    svg.current = ref;
                  }}
                  logo={LOGO}
                  logoBackgroundColor={palette.surface}
                  logoBorderRadius={s(10)}
                  logoMargin={s(3)}
                  logoSize={qrSize * 0.2}
                  quietZone={s(8)}
                  size={qrSize}
                  value={qr.value}
                />
              </View>
            ) : error ? (
              <View style={styles.placeholder}>
                <Text style={styles.errorText}>{error}</Text>
                <PrimaryButton label={t('common.tryAgain')} onPress={load} />
              </View>
            ) : (
              <Skeleton label={t('common.loading')} style={styles.qrSkeleton}>
                <Bone round={8} style={styles.qrBone} />
              </Skeleton>
            )}
          </View>
          <Text style={styles.caption}>{t('shopQr.scanCaption')}</Text>

          <View style={styles.divider} />
          <View style={styles.brandRow}>
            <Image accessibilityIgnoresInvertColors source={LOGO} style={styles.brandLogo} />
            <Text style={styles.brand}>Kaapy</Text>
            <Text style={styles.brandNote}>{t('shopQr.sameEveryTime')}</Text>
          </View>
        </View>

        {qr ? (
          <View style={styles.shareButtons}>
            <PrimaryButton
              disabled={sharing}
              icon={<MessageIcon color={palette.onAccent} size={s(20)} />}
              label={t('shopQr.shareWhatsApp')}
              onPress={() => share(true)}
            />
            <SecondaryButton disabled={sharing} label={t('shopQr.shareOther')} onPress={() => share(false)} />
            <Text style={styles.printTip}>{t('shopQr.printTip')}</Text>
          </View>
        ) : error ? null : (
          // Where the WhatsApp and other share buttons and the print tip will be.
          <Skeleton label={t('common.loading')} style={styles.shareButtons}>
            <Bone height={sizes.buttonHeight} round={radius.button} />
            <Bone height={sizes.buttonHeight} round={radius.button} />
            <Bone style={styles.printTipSkeleton} width="75%" />
          </Skeleton>
        )}

        <SectionLabel style={styles.stepsLabel}>{t('shopQr.joinTitle')}</SectionLabel>
        <View style={styles.steps}>
          {steps.map(({ Icon, text }, index) => (
            <View key={text} style={[styles.step, index < steps.length - 1 && styles.stepDivider]}>
              <View style={styles.stepIcon}>
                <Icon color={palette.accent} size={s(20)} />
              </View>
              <Text style={styles.stepNumber}>{index + 1}</Text>
              <Text style={styles.stepText}>{text}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    // Green behind the status bar; the scroll area below is the app's cream.
    safeArea: {
      backgroundColor: palette.accent,
      flex: 1,
    },
    scroll: {
      backgroundColor: palette.background,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: s(20),
      paddingTop: s(8),
    },
    band: {
      backgroundColor: palette.accent,
      borderBottomLeftRadius: s(28),
      borderBottomRightRadius: s(28),
      height: s(230),
      left: 0,
      position: 'absolute',
      right: 0,
      top: 0,
    },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
      minHeight: s(46),
    },
    title: {
      color: palette.onAccent,
      flex: 1,
      ...fonts.bold,
      fontSize: s.font(20),
      lineHeight: s.line(26),
    },
    subtitle: {
      color: palette.onAccent,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginBottom: s(46),
      marginTop: s(6),
      opacity: 0.9,
    },
    card: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderRadius: radius.hero,
      elevation: 4,
      marginBottom: s(16),
      paddingBottom: s(16),
      paddingHorizontal: s(20),
      shadowColor: '#000',
      shadowOffset: { height: 4, width: 0 },
      shadowOpacity: 0.1,
      shadowRadius: 12,
    },
    // The shop's avatar sits half above the card.
    avatarRing: {
      backgroundColor: palette.surface,
      borderRadius: s(38),
      marginTop: -s(36),
      padding: s(4),
    },
    shopName: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(20),
      lineHeight: s.line(26),
      marginTop: s(8),
      textAlign: 'center',
    },
    owner: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(14),
      marginTop: s(2),
      textAlign: 'center',
    },
    verified: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: radius.pill,
      flexDirection: 'row',
      gap: s(6),
      marginTop: s(8),
      paddingHorizontal: s(12),
      paddingVertical: s(5),
    },
    verifiedText: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(13),
    },
    qrBox: {
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: s(16),
    },
    placeholder: {
      alignItems: 'center',
      gap: s(12),
      justifyContent: 'center',
    },
    // The QR's square while it loads, filling the box.
    qrSkeleton: {
      alignSelf: 'stretch',
      flex: 1,
    },
    qrBone: {
      flex: 1,
    },
    caption: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
      lineHeight: s.line(21),
      marginTop: s(10),
      textAlign: 'center',
    },
    divider: {
      alignSelf: 'stretch',
      borderColor: palette.border,
      borderStyle: 'dashed',
      borderTopWidth: 1.5,
      marginVertical: s(14),
    },
    brandRow: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: s(6),
      justifyContent: 'center',
    },
    brandLogo: {
      height: s(22),
      width: s(22),
    },
    brand: {
      color: palette.accent,
      ...fonts.extraBold,
      fontSize: s.font(15),
    },
    brandNote: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    printTipSkeleton: {
      alignSelf: 'center',
      marginVertical: s(3),
    },
    errorText: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      textAlign: 'center',
    },
    shareButtons: {
      gap: s(10),
      marginBottom: s(18),
    },
    printTip: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
      lineHeight: s.line(18),
      textAlign: 'center',
    },
    stepsLabel: {
      marginBottom: s(8),
    },
    steps: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      paddingHorizontal: s(14),
    },
    step: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(10),
      paddingVertical: s(12),
    },
    stepDivider: {
      borderBottomColor: palette.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    stepIcon: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(20),
      height: s(40),
      justifyContent: 'center',
      width: s(40),
    },
    stepNumber: {
      color: palette.gold,
      ...fonts.extraBold,
      fontSize: s.font(18),
    },
    stepText: {
      color: palette.text,
      flex: 1,
      ...fonts.medium,
      fontSize: s.font(15),
      lineHeight: s.line(21),
    },
  });
}
