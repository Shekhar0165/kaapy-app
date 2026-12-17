import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import { Camera, CameraType } from 'react-native-camera-kit';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage, parseApiError } from '../../api/errors';
import { ScreenHeader } from '../../components/ScreenHeader';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SecondaryButton } from '../../components/SecondaryButton';
import { Bone, Skeleton } from '../../components/Skeleton';
import { useToast } from '../../components/Toast';
import { requestKhataByQr } from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import type { RootStackParamList } from '../../navigation';
import { askCameraPermission, type CameraPermission } from '../../services/camera';
import { fonts, palette } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerScan'>;

/** Kaapy shop codes; anything else is not ours (checked again by the server). */
const SHOP_QR = /^kaapy:\/\/shop\/[A-Za-z0-9_-]{16}$/;

const CAMERA_BACKGROUND = '#101512';

type Problem = { message: string; action?: 'addPhone' | 'retry' };

/**
 * Scans a shop's QR code and at once asks that shop for a khata. Then it opens
 * the shop's page (request sent) or the khata itself (there is one already).
 * The camera is asked for only here, when the customer opens the scanner.
 */
export function CustomerScanScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { markDataChanged } = useCustomerSession();
  const [permission, setPermission] = useState<CameraPermission | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** One code at a time: the camera reports the same code many times a second. */
  const handling = useRef(false);

  const ask = useCallback(async () => {
    setPermission(await askCameraPermission());
  }, []);

  useEffect(() => {
    ask();
  }, [ask]);

  async function onCode(text: string) {
    if (handling.current || problem) return;
    handling.current = true;
    const value = text.trim();
    if (!SHOP_QR.test(value)) {
      setProblem({ action: 'retry', message: t('customerScan.notKaapy') });
      handling.current = false;
      return;
    }
    setIsSending(true);
    try {
      const result = await requestKhataByQr(value);
      markDataChanged();
      if (result.outcome === 'khata_exists' && result.khataId) {
        showToast(t('customerScan.hasKhata', { shop: result.shopName }));
        navigation.replace('CustomerKhata', { khataId: result.khataId });
        return;
      }
      showToast(
        result.outcome === 'requested'
          ? t('customerScan.sent', { shop: result.shopName })
          : t('customerScan.alreadySent', { shop: result.shopName }),
      );
      navigation.replace('CustomerShop', { shopId: result.shopId });
    } catch (failure) {
      const { code } = parseApiError(failure);
      setIsSending(false);
      handling.current = false;
      if (code === 'phone_required') {
        setProblem({ action: 'addPhone', message: t('errors.codes.phone_required') });
      } else if (code === 'request_limit') {
        setProblem({ message: t('errors.codes.request_limit') });
      } else {
        setProblem({ action: 'retry', message: friendlyErrorMessage(failure, 'customerScan.failed') });
      }
    }
  }

  if (permission !== 'granted') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <ScreenHeader onBack={navigation.goBack} title={t('customerScan.title')} />
          {permission === null ? (
            <Skeleton label={t('common.loading')} style={styles.skeleton}>
              {/* The rounded camera area, then the hint under it. */}
              <Bone round={24} style={styles.skeletonCamera} />
              <View style={styles.skeletonHint}>
                <Bone height={13} width="70%" />
              </View>
            </Skeleton>
          ) : (
            <View style={styles.permission}>
              <Text style={styles.body}>{t('customerScan.cameraNeeded')}</Text>
              {permission === 'blocked' ? (
                <PrimaryButton label={t('common.openSettings')} onPress={() => Linking.openSettings()} />
              ) : (
                <PrimaryButton label={t('customerScan.allowCamera')} onPress={ask} />
              )}
            </View>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bar}>
        <ScreenHeader onBack={navigation.goBack} title={t('customerScan.title')} />
      </View>
      <View style={styles.camera}>
        <Camera
          cameraType={CameraType.Back}
          onReadCode={(event) => onCode(event.nativeEvent.codeStringValue)}
          scanBarcode={!problem && !isSending}
          style={StyleSheet.absoluteFill}
        />
        <View pointerEvents="none" style={styles.frame} />
      </View>
      {problem ? (
        <View accessibilityLiveRegion="polite">
          <Text style={[styles.hint, styles.problem]}>{problem.message}</Text>
          <View style={styles.footer}>
            {problem.action === 'addPhone' ? (
              <PrimaryButton
                label={t('customerHome.addPhone')}
                onPress={() => navigation.replace('CustomerPhone')}
                style={styles.footerButton}
              />
            ) : problem.action === 'retry' ? (
              <PrimaryButton label={t('customerScan.scanAgain')} onPress={() => setProblem(null)} style={styles.footerButton} />
            ) : (
              <SecondaryButton label={t('common.back')} onPress={navigation.goBack} style={styles.footerButton} />
            )}
          </View>
        </View>
      ) : (
        <View style={styles.sending}>
          {isSending ? <ActivityIndicator color={palette.accent} /> : null}
          <Text style={styles.hint}>{isSending ? t('customerScan.sending') : t('customerScan.hint')}</Text>
        </View>
      )}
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
      flex: 1,
      paddingHorizontal: s(20),
    },
    bar: {
      paddingHorizontal: s(20),
    },
    body: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
    },
    permission: {
      gap: s(14),
      marginTop: s(4),
    },
    skeleton: {
      flex: 1,
    },
    skeletonCamera: {
      flex: 1,
      height: 'auto',
    },
    skeletonHint: {
      alignItems: 'center',
      paddingBottom: s(26),
      paddingTop: s(16),
    },
    // The board's dark rounded camera area with a gold frame.
    camera: {
      alignItems: 'center',
      backgroundColor: CAMERA_BACKGROUND,
      borderRadius: s(24),
      flex: 1,
      justifyContent: 'center',
      marginHorizontal: s(20),
      overflow: 'hidden',
    },
    frame: {
      borderColor: palette.gold,
      borderRadius: s(24),
      borderWidth: 3,
      height: s(220),
      width: s(220),
    },
    sending: {
      alignItems: 'center',
      gap: s(8),
      paddingBottom: s(26),
      paddingHorizontal: s(20),
      paddingTop: s(16),
    },
    hint: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      textAlign: 'center',
    },
    problem: {
      color: palette.text,
      ...fonts.semiBold,
      paddingHorizontal: s(20),
      paddingTop: s(16),
    },
    footer: {
      flexDirection: 'row',
      gap: s(10),
      paddingBottom: s(26),
      paddingHorizontal: s(20),
      paddingTop: s(12),
    },
    footerButton: {
      flex: 1,
    },
  });
}
