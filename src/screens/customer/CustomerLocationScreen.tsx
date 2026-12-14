import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../../api/errors';
import { FormMessage } from '../../components/FormMessage';
import { FormScreen } from '../../components/FormScreen';
import { MapPinIcon } from '../../components/icons';
import { PrimaryButton } from '../../components/PrimaryButton';
import { SecondaryButton } from '../../components/SecondaryButton';
import { useToast } from '../../components/Toast';
import {
  getCustomerProfile,
  setCustomerLocation,
  type CustomerLocation,
} from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import { t as translate } from '../../i18n';
import type { RootStackParamList } from '../../navigation';
import { getCurrentLocation, LocationError, type LocationErrorCode } from '../../services/location';
import { fonts, palette, radius } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerLocation'>;

const OFFERED_KEY = (accountId: string) => `@kaapy/customer-location-offered:${accountId}`;

/**
 * True once per account, right after sign-in, when the customer has no saved
 * location: the app then offers this screen (with Not now). Never again after
 * that; the Account tab is where they add, update or remove it later.
 */
export async function shouldOfferLocation(): Promise<boolean> {
  try {
    const profile = await getCustomerProfile();
    if (profile.location) return false;
    const key = OFFERED_KEY(profile.id);
    if ((await AsyncStorage.getItem(key)) === 'yes') return false;
    await AsyncStorage.setItem(key, 'yes');
    return true;
  } catch {
    return false;
  }
}

/** "Kothrud, Pune", or null when the server could not find the area. */
export function placeLabel(location: CustomerLocation): string | null {
  const parts = [location.area, location.city].filter((part) => part.trim().length > 0);
  return parts.length > 0 ? parts.join(', ') : null;
}

function locationErrorMessage(code: LocationErrorCode): string {
  switch (code) {
    case 'permission_denied':
      return translate('customerLocation.errors.permission_denied');
    case 'permission_blocked':
      return translate('customerLocation.errors.permission_blocked');
    case 'gps_off':
      return translate('customerLocation.errors.gps_off');
    default:
      return translate('customerLocation.errors.timeout');
  }
}

/**
 * Shares the customer's location once: one GPS fix, taken only when they tap
 * the button, saved to their account (the server looks up the area). Kaapy
 * never tracks them in the background. Optional: offered once after sign-in,
 * and from Account any time to update it.
 */
export function CustomerLocationScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { markDataChanged } = useCustomerSession();
  const firstTime = route.params?.firstTime === true;
  const [saved, setSaved] = useState<CustomerLocation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (firstTime) return;
    getCustomerProfile()
      .then((profile) => setSaved(profile.location))
      .catch(() => undefined);
  }, [firstTime]);

  async function share() {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setBlocked(false);
    setIsBusy(true);
    try {
      const fix = await getCurrentLocation();
      await setCustomerLocation({
        accuracyMeters: Math.round(fix.accuracyM),
        latitude: fix.coords.lat,
        longitude: fix.coords.lng,
      });
      markDataChanged();
      showToast(t('customerLocation.saved'));
      navigation.goBack();
    } catch (failure) {
      if (failure instanceof LocationError) {
        setBlocked(failure.code === 'permission_blocked');
        setError(locationErrorMessage(failure.code));
      } else {
        setError(friendlyErrorMessage(failure, 'customerLocation.saveFailed'));
      }
    } finally {
      busy.current = false;
      setIsBusy(false);
    }
  }

  const savedLabel = saved ? (placeLabel(saved) ?? t('customerLocation.savedNoArea')) : null;

  return (
    <FormScreen
      footer={
        <View style={styles.footer}>
          {firstTime ? (
            <SecondaryButton
              disabled={isBusy}
              label={t('common.notNow')}
              onPress={navigation.goBack}
              style={styles.footerButton}
            />
          ) : null}
          <PrimaryButton
            disabled={isBusy}
            label={isBusy ? t('location.finding') : saved ? t('customerLocation.update') : t('customerLocation.share')}
            onPress={share}
            style={styles.footerButton}
          />
        </View>
      }
      onBack={navigation.goBack}
      subtitle={t('customerLocation.subtitle')}
      title={saved ? t('customerLocation.updateTitle') : t('customerLocation.title')}
    >
      <View style={styles.note}>
        <MapPinIcon color={palette.accent} size={s(20)} />
        <Text style={styles.noteText}>{t('customerLocation.privacy')}</Text>
      </View>

      {savedLabel ? (
        <Text style={styles.current}>{t('customerLocation.current', { place: savedLabel })}</Text>
      ) : null}

      {error ? <FormMessage message={error} style={styles.message} /> : null}
      {blocked ? (
        <SecondaryButton
          label={t('common.openSettings')}
          onPress={() => Linking.openSettings()}
          style={styles.message}
        />
      ) : null}
    </FormScreen>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    // The board's tinted card with a green border.
    note: {
      alignItems: 'flex-start',
      backgroundColor: palette.accentSoft,
      borderColor: palette.accent,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      marginBottom: s(12),
      padding: s(13),
    },
    noteText: {
      color: palette.text,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
    },
    current: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
      paddingVertical: s(14),
    },
    message: {
      marginTop: s(12),
    },
    footer: {
      flexDirection: 'row',
      gap: s(10),
    },
    footerButton: {
      flex: 1,
    },
  });
}
