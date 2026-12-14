import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage, parseApiError } from '../../api/errors';
import { Avatar } from '../../components/Avatar';
import { BackButton } from '../../components/BackButton';
import { ClockIcon } from '../../components/icons';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SectionLabel } from '../../components/SectionLabel';
import { useToast } from '../../components/Toast';
import { fetchShop, KHATA_REQUESTS_PER_DAY, requestKhata, type CustomerShopDetail } from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import type { RootStackParamList } from '../../navigation';
import { fonts, palette, radius } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { relativeDayShort } from '../../utils/datetime';
import { formatDistance } from '../../utils/distance';
import { formatPaise } from '../../utils/money';
import { useSuccess } from '../../animations/Success';
import { balanceText } from './CustomerHomeScreen';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerShop'>;

/**
 * One shop as a customer sees it: name, address, how far it is, and their
 * khata there. Without one they can ask the shop to open it (3 requests a
 * day); the shop accepts or declines.
 */
export function CustomerShopScreen({ navigation, route }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { celebrate } = useSuccess();
  const { t } = useTranslation();
  const { dataVersion, markDataChanged } = useCustomerSession();
  const { showToast } = useToast();
  const { shopId } = route.params;
  const [shop, setShop] = useState<CustomerShopDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);
  const [requestError, setRequestError] = useState<{ message: string; addPhone: boolean } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setShop(await fetchShop(shopId));
    } catch (loadError) {
      setError(friendlyErrorMessage(loadError, 'customerShop.loadFailed'));
    }
  }, [shopId]);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  async function sendRequest() {
    if (isRequesting) return;
    setIsRequesting(true);
    setRequestError(null);
    try {
      const result = await requestKhata(shopId);
      if (result.outcome !== 'khata_exists') celebrate({ title: t('success.requestSent') });
      showToast(
        result.outcome === 'khata_exists'
          ? t('customerScan.hasKhata', { shop: result.shopName })
          : t('customerScan.sent', { shop: result.shopName }),
      );
      markDataChanged();
      await load();
    } catch (failure) {
      const { code } = parseApiError(failure);
      setRequestError({
        addPhone: code === 'phone_required',
        message: friendlyErrorMessage(failure, 'customerShop.requestFailed'),
      });
      if (code === 'request_limit') await load();
    } finally {
      setIsRequesting(false);
    }
  }

  if (!shop) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <View style={styles.backRow}>
            <BackButton onPress={navigation.goBack} />
          </View>
          {error ? (
            <View style={styles.errorState}>
              <Text style={styles.muted}>{error}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={load} />
            </View>
          ) : (
            <ActivityIndicator accessibilityLabel={t('common.loading')} color={palette.accent} style={styles.loading} />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const place = [shop.area, shop.city].filter(Boolean).join(', ');
  const address = shop.address;
  const khata = shop.khata;
  const owes = (khata?.balance ?? 0) > 0;
  const canAsk = !khata && shop.request?.status !== 'pending';

  let action: { label: string; onPress: () => void; disabled?: boolean } | null = null;
  if (khata) {
    action = { label: t('customerShop.viewEntries'), onPress: () => navigation.navigate('CustomerKhata', { khataId: khata.id }) };
  } else if (canAsk && requestError?.addPhone) {
    action = { label: t('customerHome.addPhone'), onPress: () => navigation.navigate('CustomerPhone') };
  } else if (canAsk && shop.requestsLeftToday > 0) {
    action = {
      disabled: isRequesting,
      label: isRequesting ? t('customerShop.requesting') : t('customerShop.requestKhata'),
      onPress: sendRequest,
    };
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bar}>
        <ScreenHeader onBack={navigation.goBack} title={shop.name} />
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.heading}>
          <Avatar fontSize={30} name={shop.name} size={72} tone="teal" />
          <Text style={styles.title}>{shop.name}</Text>
          {shop.distanceMeters !== null ? (
            <View style={styles.distancePill}>
              <Text style={styles.distanceText}>
                {t('customerShop.away', { distance: formatDistance(shop.distanceMeters) })}
              </Text>
            </View>
          ) : null}
          {place ? <Text style={styles.meta}>{place}</Text> : null}
        </View>

        <View style={styles.card}>
          <SectionLabel style={styles.cardLabel}>{t('customerShop.address')}</SectionLabel>
          {address ? (
            <>
              <Text style={styles.addressLine}>{address.line1}</Text>
              {address.line2 ? <Text style={styles.addressLine}>{address.line2}</Text> : null}
              <Text style={styles.addressLine}>
                {[address.city, address.state].filter(Boolean).join(', ')}
                {address.pincode ? ` ${address.pincode}` : ''}
              </Text>
            </>
          ) : (
            <Text style={styles.muted}>{t('customerShop.noAddress')}</Text>
          )}
        </View>

        <View style={styles.card}>
          <SectionLabel style={styles.cardLabel}>{t('customerShop.yourKhata')}</SectionLabel>
          {khata ? (
            <>
              <Text style={styles.muted}>{balanceText(khata.balance, t)}</Text>
              <Text style={[styles.balance, { color: owes ? palette.due : palette.teal }]}>
                {formatPaise(khata.balance)}
              </Text>
              {khata.lastEntryAt ? (
                <Text style={styles.muted}>
                  {t('customerHome.lastEntry', { when: relativeDayShort(khata.lastEntryAt) })}
                </Text>
              ) : null}
            </>
          ) : shop.request?.status === 'pending' ? (
            <View accessibilityLiveRegion="polite" style={styles.pending}>
              <View style={styles.pendingHeading}>
                <ClockIcon color={palette.teal} size={s(20)} />
                <Text style={styles.pendingTitle}>{t('customerShop.requestSent')}</Text>
              </View>
              <Text style={styles.muted}>
                {t('customerShop.requestWaiting', { shop: shop.name, when: relativeDayShort(shop.request.createdAt) })}
              </Text>
            </View>
          ) : (
            <>
              <Text style={styles.muted}>{t('customerShop.noKhata')}</Text>
              {shop.request?.status === 'declined' ? (
                <Text style={styles.muted}>{t('customerShop.requestDeclined')}</Text>
              ) : null}
              {requestError ? <Text style={styles.requestError}>{requestError.message}</Text> : null}
              {requestError?.addPhone ? null : shop.requestsLeftToday > 0 ? (
                <Text style={styles.hint}>
                  {t('customerShop.requestsLeft', { count: shop.requestsLeftToday, total: KHATA_REQUESTS_PER_DAY })}
                </Text>
              ) : (
                <Text style={styles.requestError}>{t('errors.codes.request_limit')}</Text>
              )}
            </>
          )}
        </View>
      </ScrollView>
      {action ? (
        <View style={styles.footer}>
          <PrimaryButton disabled={action.disabled} label={action.label} onPress={action.onPress} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    bar: {
      paddingHorizontal: s(20),
    },
    backRow: {
      paddingBottom: s(12),
      paddingTop: s(8),
    },
    content: {
      flexGrow: 1,
      paddingBottom: s(12),
      paddingHorizontal: s(20),
    },
    heading: {
      alignItems: 'center',
      gap: s(6),
      marginBottom: s(14),
    },
    title: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(20),
      marginTop: s(2),
      textAlign: 'center',
    },
    distancePill: {
      backgroundColor: palette.accentSoft,
      borderRadius: radius.pill,
      paddingHorizontal: s(9),
      paddingVertical: s(3),
    },
    distanceText: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(12),
    },
    meta: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
      textAlign: 'center',
    },
    muted: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
    },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(4),
      marginBottom: s(12),
      padding: s(14),
    },
    cardLabel: {
      marginBottom: s(4),
    },
    addressLine: {
      color: palette.text,
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(22),
    },
    balance: {
      ...fonts.extraBold,
      fontSize: s.font(32),
    },
    pending: {
      gap: s(6),
    },
    pendingHeading: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(8),
    },
    pendingTitle: {
      color: palette.teal,
      ...fonts.bold,
      fontSize: s.font(16),
    },
    requestError: {
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      lineHeight: s.line(20),
      marginTop: s(8),
    },
    hint: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
      marginTop: s(6),
    },
    footer: {
      paddingBottom: s(26),
      paddingHorizontal: s(20),
      paddingTop: s(12),
    },
    loading: {
      marginTop: s(32),
    },
    errorState: {
      gap: s(12),
      paddingTop: s(24),
    },
  });
}
