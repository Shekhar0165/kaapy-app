import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { launchCamera, launchImageLibrary, type ImagePickerResponse } from 'react-native-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../api/errors';
import { fetchShopKyc, submitShopKyc, type KycImageKind, type KycPhoto, type KycView } from '../api/kyc';
import { fetchCustomerKyc, submitCustomerKyc } from '../customer/api';
import { FadeIn } from '../animations/motion';
import { FormMessage } from '../components/FormMessage';
import { CheckIcon, ClockIcon, UserIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { usePopup } from '../components/Popup';
import { ScreenHeader } from '../components/ScreenHeader';
import { SecondaryButton } from '../components/SecondaryButton';
import { Bone, BoneText, Skeleton } from '../components/Skeleton';
import { askCameraPermission } from '../services/camera';
import { fonts, palette, radius, sizes } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';

/** Small enough for the server's 4 MB limit and quick to send on a slow network. */
const PICK_OPTIONS = { includeBase64: false, maxHeight: 1600, maxWidth: 1600, mediaType: 'photo', quality: 0.8 } as const;

type Props = {
  /** Both roles send the Aadhaar front, back and a selfie. */
  role: 'shop' | 'customer';
  onBack: () => void;
  load: () => Promise<KycView>;
  submit: (photos: Record<KycImageKind, KycPhoto>) => Promise<KycView>;
  /** The next step once verified (shop: add the bank account; customer: back to Kaapy credit). */
  onVerified?: () => void;
};

/**
 * Aadhaar KYC: the status (verified, under review, not accepted), and the
 * photo form when there is nothing yet or it was not accepted. The server
 * reads the card and approves it at once or sends it to the Kaapy team.
 */
export function KycScreen({ role, onBack, load, submit, onVerified }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { showPopup } = usePopup();
  const kinds: KycImageKind[] = ['front', 'back', 'selfie'];
  const [kyc, setKyc] = useState<KycView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [photos, setPhotos] = useState<Partial<Record<KycImageKind, KycPhoto>>>({});
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoadError(null);
    setIsRefreshing(true);
    try {
      setKyc(await load());
    } catch (failure) {
      setLoadError(friendlyErrorMessage(failure, 'kyc.loadFailed'));
    } finally {
      setIsRefreshing(false);
    }
  }, [load]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function handlePicked(kind: KycImageKind, result: ImagePickerResponse) {
    if (result.didCancel) return;
    const asset = result.assets?.[0];
    if (result.errorCode || !asset?.uri) {
      setError(t('kyc.cameraFailed'));
      return;
    }
    setError(null);
    setPhotos((current) => ({ ...current, [kind]: { fileName: asset.fileName, type: asset.type, uri: asset.uri! } }));
  }

  async function takePhoto(kind: KycImageKind) {
    const permission = await askCameraPermission();
    if (permission !== 'granted') {
      setError(t('kyc.cameraFailed'));
      return;
    }
    const result = await launchCamera({
      ...PICK_OPTIONS,
      cameraType: kind === 'selfie' ? 'front' : 'back',
      saveToPhotos: false,
    });
    handlePicked(kind, result);
  }

  async function chooseFromGallery(kind: KycImageKind) {
    handlePicked(kind, await launchImageLibrary({ ...PICK_OPTIONS, selectionLimit: 1 }));
  }

  function pick(kind: KycImageKind) {
    // A selfie must be taken now, never picked from the gallery.
    if (kind === 'selfie') {
      takePhoto(kind);
      return;
    }
    showPopup({
      icon: 'camera',
      primary: { label: t('kyc.takePhoto'), onPress: () => takePhoto(kind) },
      alternate: { label: t('kyc.chooseGallery'), onPress: () => chooseFromGallery(kind) },
      secondary: { label: t('common.cancel') },
      title: t(`kyc.${kind}`),
    });
  }

  async function send() {
    if (kinds.some((kind) => !photos[kind])) {
      setError(t('kyc.missing'));
      return;
    }
    setIsSending(true);
    setError(null);
    try {
      const result = await submit(photos as Record<KycImageKind, KycPhoto>);
      setKyc(result);
      setPhotos({});
      if (result.status === 'verified') {
        showPopup(
          role === 'shop'
            ? {
                icon: 'shield',
                message: t('kyc.verifiedNextShop'),
                primary: { label: t('withdraw.addBank'), onPress: onVerified },
                secondary: { label: t('common.notNow') },
                title: t('success.kycVerified'),
              }
            : {
                icon: 'shield',
                message: t('kyc.verifiedNextCustomer'),
                primary: { label: t('common.continue'), onPress: onVerified },
                title: t('success.kycVerified'),
              },
        );
      } else if (result.status === 'pending_review') {
        showPopup({
          icon: 'clock',
          message: t('kyc.pendingNote'),
          primary: { label: t('common.ok') },
          title: t('success.kycSent'),
          tone: 'gold',
        });
      }
    } catch (failure) {
      setError(friendlyErrorMessage(failure, 'kyc.submitFailed'));
    } finally {
      setIsSending(false);
    }
  }

  const header = <ScreenHeader onBack={onBack} title={t('kyc.title')} />;

  if (!kyc) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View style={styles.content}>
          {header}
          {loadError ? (
            <View style={styles.gap}>
              <Text style={styles.paragraph}>{loadError}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={refresh} />
            </View>
          ) : (
            // The photo form: intro, the three photo slots, tips and the Submit button.
            <Skeleton label={t('common.loading')} style={styles.skeleton}>
              <View style={styles.paragraphSkeleton}>
                <BoneText lines={3} />
              </View>
              <View style={styles.slots}>
                {[0, 1, 2].map((index) => (
                  <View key={index} style={styles.slotSkeleton}>
                    <Bone height={56} round={8} width={s(80)} />
                    <View style={styles.slotCopy}>
                      <Bone height={15} width="55%" />
                      <Bone width="85%" />
                    </View>
                    <Bone height={14} width={s(36)} />
                  </View>
                ))}
              </View>
              <Bone style={styles.hintSkeleton} width="80%" />
              <View style={styles.spacer} />
              <Bone height={sizes.buttonHeight} round={radius.button} />
            </Skeleton>
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (kyc.status === 'verified') {
    return (
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          {header}
          <FadeIn from="scale">
            <View accessible style={[styles.statusCard, styles.verifiedCard]}>
              <View style={[styles.statusIcon, styles.verifiedIcon]}>
                <CheckIcon color={palette.onAccent} size={s(22)} />
              </View>
              <Text style={styles.statusTitle}>{t('kyc.verifiedTitle')}</Text>
              {kyc.nameOnCard ? <Text style={styles.statusName}>{kyc.nameOnCard}</Text> : null}
              {kyc.aadhaarLast4 ? <Text style={styles.statusNote}>{t('kyc.verifiedNote', { last4: kyc.aadhaarLast4 })}</Text> : null}
            </View>
          </FadeIn>
          <Text style={styles.hint}>{t('kyc.privacy')}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (kyc.status === 'pending_review') {
    return (
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          {header}
          <FadeIn from="scale">
            <View accessible style={[styles.statusCard, styles.pendingCard]}>
              <View style={[styles.statusIcon, styles.pendingIcon]}>
                <ClockIcon color={palette.onGold} size={s(22)} />
              </View>
              <Text style={styles.statusTitle}>{t('kyc.pendingTitle')}</Text>
              <Text style={styles.statusNote}>{t('kyc.pendingNote')}</Text>
            </View>
          </FadeIn>
          {loadError ? <FormMessage message={loadError} style={styles.message} /> : null}
          <View style={styles.spacer} />
          <SecondaryButton
            disabled={isRefreshing}
            label={isRefreshing ? t('common.loading') : t('kyc.refresh')}
            onPress={refresh}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const rejected = kyc.status === 'rejected';
  const rejectText = rejected
    ? kyc.rejectCode === 'rejected_by_staff' && kyc.rejectReason
      ? `${t('kyc.reject.rejected_by_staff')} ${kyc.rejectReason}`
      : kyc.rejectCode
        ? t(`kyc.reject.${kyc.rejectCode}`, { defaultValue: t('kyc.tryAgainNote') })
        : t('kyc.tryAgainNote')
    : null;

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        {header}
        {rejected ? (
          <View accessible style={styles.rejectBox}>
            <Text style={styles.rejectTitle}>{t('kyc.rejectedTitle')}</Text>
            <Text style={styles.rejectText}>{rejectText}</Text>
          </View>
        ) : null}
        <Text style={styles.paragraph}>
          {t('kyc.intro')} {role === 'shop' ? t('kyc.whyShop') : t('kyc.whyCustomer')}
        </Text>

        {!kyc.available ? (
          <FormMessage message={t('kyc.unavailable')} style={styles.message} />
        ) : (
          <>
            <View style={styles.slots}>
              {kinds.map((kind) => (
                <PhotoSlot
                  key={kind}
                  disabled={isSending}
                  hint={t(`kyc.${kind}Hint`)}
                  label={t(`kyc.${kind}`)}
                  onPress={() => pick(kind)}
                  photo={photos[kind]}
                  s={s}
                  t={t}
                />
              ))}
            </View>
            <Text style={styles.hint}>{t('kyc.tips')}</Text>
            <Text style={styles.hint}>{t('kyc.privacy')}</Text>
            {error ? <FormMessage message={error} style={styles.message} /> : null}
            {isSending ? (
              <View style={styles.sending}>
                <ActivityIndicator color={palette.accent} />
                <Text style={styles.sendingText}>{t('kyc.checking')}</Text>
              </View>
            ) : null}
            <View style={styles.spacer} />
            <PrimaryButton disabled={isSending} label={t('kyc.submit')} onPress={send} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function PhotoSlot({
  label,
  hint,
  photo,
  disabled,
  onPress,
  s,
  t,
}: {
  label: string;
  hint: string;
  photo?: KycPhoto;
  disabled?: boolean;
  onPress: () => void;
  s: Scale;
  t: (key: string) => string;
}) {
  const styles = createStyles(s);
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.slot, photo && styles.slotDone, pressed && styles.pressed]}
    >
      {photo ? (
        <Image accessibilityIgnoresInvertColors source={{ uri: photo.uri }} style={styles.thumb} />
      ) : (
        <View style={styles.thumbEmpty}>
          <UserIcon color={palette.muted} size={s(22)} />
        </View>
      )}
      <View style={styles.slotCopy}>
        <Text style={styles.slotLabel}>{label}</Text>
        <Text style={styles.slotHint}>{hint}</Text>
      </View>
      <Text style={styles.slotAction}>{photo ? t('kyc.change') : t('kyc.add')}</Text>
    </Pressable>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(16), paddingHorizontal: s(20) },
    gap: { gap: s(12), paddingTop: s(16) },
    skeleton: { flex: 1 },
    paragraphSkeleton: { marginBottom: s(14), paddingVertical: s(4) },
    hintSkeleton: { marginTop: s(14) },
    paragraph: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(21), marginBottom: s(14) },
    hint: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(19), marginTop: s(10) },
    message: { marginTop: s(12) },
    spacer: { flex: 1, minHeight: s(20) },
    pressed: { opacity: 0.7 },
    slots: { gap: s(10) },
    slot: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderStyle: 'dashed',
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: s(12),
      padding: s(12),
    },
    slotSkeleton: {
      alignItems: 'center',
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: s(12),
      padding: s(12),
    },
    slotDone: { borderColor: palette.accent, borderStyle: 'solid' },
    thumb: { borderRadius: s(8), height: s(56), width: s(80) },
    thumbEmpty: {
      alignItems: 'center',
      backgroundColor: palette.track,
      borderRadius: s(8),
      height: s(56),
      justifyContent: 'center',
      width: s(80),
    },
    slotCopy: { flex: 1, gap: s(2) },
    slotLabel: { color: palette.text, ...fonts.bold, fontSize: s.font(15) },
    slotHint: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(17) },
    slotAction: { color: palette.accent, ...fonts.bold, fontSize: s.font(14) },
    sending: { alignItems: 'center', flexDirection: 'row', gap: s(10), marginTop: s(14) },
    sendingText: { color: palette.text, flex: 1, ...fonts.medium, fontSize: s.font(14), lineHeight: s.line(20) },
    statusCard: {
      alignItems: 'center',
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(6),
      marginTop: s(8),
      paddingHorizontal: s(16),
      paddingVertical: s(22),
    },
    verifiedCard: { backgroundColor: palette.accentSoft, borderColor: palette.accent },
    pendingCard: { backgroundColor: palette.goldSoft, borderColor: palette.gold },
    statusIcon: { alignItems: 'center', borderRadius: s(24), height: s(48), justifyContent: 'center', marginBottom: s(4), width: s(48) },
    verifiedIcon: { backgroundColor: palette.accent },
    pendingIcon: { backgroundColor: palette.gold },
    statusTitle: { color: palette.text, ...fonts.extraBold, fontSize: s.font(20) },
    statusName: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15) },
    statusNote: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(20), textAlign: 'center' },
    rejectBox: {
      backgroundColor: palette.dangerSoft,
      borderColor: palette.danger,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(4),
      marginBottom: s(14),
      padding: s(14),
    },
    rejectTitle: { color: palette.danger, ...fonts.bold, fontSize: s.font(15) },
    rejectText: { color: palette.text, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(20) },
  });
}

/** The shop owner's KYC (Profile > KYC). */
export function ShopKycScreen({ navigation }: { navigation: { goBack: () => void; navigate: (screen: 'BankAccount') => void } }) {
  return (
    <KycScreen
      load={fetchShopKyc}
      onBack={navigation.goBack}
      onVerified={() => navigation.navigate('BankAccount')}
      role="shop"
      submit={submitShopKyc}
    />
  );
}

/** The customer's KYC (Account > KYC, or from Kaapy credit). */
export function CustomerKycScreen({ navigation }: { navigation: { goBack: () => void } }) {
  return (
    <KycScreen
      load={fetchCustomerKyc}
      onBack={navigation.goBack}
      onVerified={navigation.goBack}
      role="customer"
      submit={submitCustomerKyc}
    />
  );
}
