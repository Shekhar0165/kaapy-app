import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { FadeIn, motion } from '../animations/motion';
import { useSuccess } from '../animations/Success';
import { emitCustomersChanged } from '../api/customerEvents';
import { friendlyErrorMessage, parseApiError } from '../api/errors';
import {
  acceptKhataRequest,
  declineKhataRequest,
  emitKhataRequestsChanged,
  fetchKhataRequests,
  type ShopKhataRequest,
} from '../api/khataRequests';
import { Avatar } from '../components/Avatar';
import { ScreenHeader } from '../components/ScreenHeader';
import { QrCodeIcon } from '../components/icons';
import { FormInput } from '../components/FormInput';
import { PrimaryButton } from '../components/PrimaryButton';
import { SecondaryButton } from '../components/SecondaryButton';
import { Bone, BoneCircle, Skeleton } from '../components/Skeleton';
import { useToast } from '../components/Toast';
import type { CustomersStackParamList } from '../navigation';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { containsHtml } from '../utils/address';
import { relativeDayShort } from '../utils/datetime';
import { formatPhone } from '../utils/format';

type Props = NativeStackScreenProps<CustomersStackParamList, 'KhataRequests'>;

const NAME_MIN = 2;
const NAME_MAX = 60;

/**
 * Customers who asked this shop for a khata (they scanned the shop's QR code or
 * asked from its page in the app). Accept opens the khata under their verified
 * number, with the name the owner confirms; Decline closes the request.
 */
export function KhataRequestsScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const [items, setItems] = useState<ShopKhataRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await fetchKhataRequests();
      setItems(list.items);
      setError(null);
    } catch (loadError) {
      setError(friendlyErrorMessage(loadError, 'khataRequests.loadFailed'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function refresh() {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }

  const remove = useCallback((id: string) => {
    setItems((current) => current?.filter((item) => item.id !== id) ?? current);
    emitKhataRequestsChanged();
  }, []);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <FlatList
        contentContainerStyle={styles.content}
        data={items ?? []}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          items === null ? (
            error ? (
              <View style={styles.state}>
                <Text style={styles.stateText}>{error}</Text>
                <PrimaryButton label={t('common.tryAgain')} onPress={load} />
              </View>
            ) : (
              // Request cards: who asked, the name field, Decline and Accept.
              <Skeleton label={t('common.loading')}>
                {[0, 1].map((index) => (
                  <View key={index} style={styles.card}>
                    <View style={styles.cardHeader}>
                      <BoneCircle />
                      <View style={styles.cardCopy}>
                        <Bone height={15} width="55%" />
                        <Bone width="40%" />
                      </View>
                    </View>
                    <Bone height={58} round={radius.input} />
                    <View style={styles.actions}>
                      <Bone height={54} round={radius.button} style={styles.action} />
                      <Bone height={54} round={radius.button} style={styles.action} />
                    </View>
                  </View>
                ))}
              </Skeleton>
            )
          ) : (
            <View style={styles.state}>
              <Text style={styles.stateTitle}>{t('khataRequests.emptyTitle')}</Text>
              <Text style={styles.stateText}>{t('khataRequests.emptyText')}</Text>
              <PrimaryButton
                icon={<QrCodeIcon color={palette.onAccent} size={s(20)} />}
                label={t('home.showQr')}
                onPress={() => navigation.navigate('ShopQr')}
              />
            </View>
          )
        }
        ListHeaderComponent={
          <View>
            <FadeIn distance={12}>
              <ScreenHeader onBack={navigation.goBack} title={t('khataRequests.title')} />
            </FadeIn>
            <FadeIn delay={motion.stagger} distance={12}>
              <Text style={styles.subtitle}>{t('khataRequests.subtitle')}</Text>
            </FadeIn>
            {items !== null && error ? <Text style={styles.inlineError}>{error}</Text> : null}
          </View>
        }
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={refresh} refreshing={isRefreshing} tintColor={palette.accent} />
        }
        renderItem={({ item, index }) => (
          <FadeIn delay={(Math.min(index, 8) + 2) * motion.stagger} distance={12}>
            <RequestCard onDone={remove} request={item} styles={styles} />
          </FadeIn>
        )}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

function RequestCard({
  request,
  onDone,
  styles,
}: {
  request: ShopKhataRequest;
  onDone: (id: string) => void;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { celebrate } = useSuccess();
  const [name, setName] = useState(request.name ?? '');
  const [nameError, setNameError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const phone = formatPhone(request.phone);

  async function accept() {
    const trimmed = name.trim();
    if (trimmed.length < NAME_MIN) {
      setNameError(t('khataRequests.nameTooShort'));
      return;
    }
    if (containsHtml(trimmed)) {
      setNameError(t('khataRequests.nameInvalid'));
      return;
    }
    setNameError(undefined);
    setError(null);
    setBusy('accept');
    try {
      await acceptKhataRequest(request.id, trimmed);
      emitCustomersChanged();
      showToast(t('khataRequests.accepted', { name: trimmed }));
      celebrate({ title: t('success.khataAdded') });
      onDone(request.id);
    } catch (failure) {
      setBusy(null);
      if (parseApiError(failure).code === 'request_closed') {
        onDone(request.id);
        return;
      }
      setError(friendlyErrorMessage(failure, 'khataRequests.actionFailed'));
    }
  }

  async function decline() {
    setError(null);
    setBusy('decline');
    try {
      await declineKhataRequest(request.id);
      showToast(t('khataRequests.declined'));
      onDone(request.id);
    } catch (failure) {
      setBusy(null);
      if (parseApiError(failure).code === 'request_closed') {
        onDone(request.id);
        return;
      }
      setError(friendlyErrorMessage(failure, 'khataRequests.actionFailed'));
    }
  }

  const how = request.source === 'qr' ? t('khataRequests.viaQr') : t('khataRequests.viaApp');

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Avatar name={request.name || phone} tone="teal" />
        <View style={styles.cardCopy}>
          <Text numberOfLines={1} style={styles.cardName}>
            {request.name || phone}
          </Text>
          {request.name ? <Text style={styles.cardMeta}>{phone}</Text> : null}
          <Text style={styles.cardMeta}>
            {how} · {relativeDayShort(request.createdAt)}
          </Text>
        </View>
      </View>

      <FormInput
        autoCapitalize="words"
        editable={busy === null}
        error={nameError}
        label={t('khataRequests.nameLabel')}
        maxLength={NAME_MAX}
        onChangeText={setName}
        placeholder={t('khataRequests.namePlaceholder')}
        value={name}
      />

      {error ? <Text style={styles.cardError}>{error}</Text> : null}

      <View style={styles.actions}>
        <SecondaryButton
          accessibilityLabel={t('khataRequests.declineA11y', { name: request.name || phone })}
          disabled={busy !== null}
          label={busy === 'decline' ? t('khataRequests.declining') : t('khataRequests.decline')}
          onPress={decline}
          style={styles.action}
        />
        <PrimaryButton
          accessibilityLabel={t('khataRequests.acceptA11y', { name: request.name || phone })}
          disabled={busy !== null}
          label={busy === 'accept' ? t('khataRequests.accepting') : t('khataRequests.accept')}
          onPress={accept}
          style={styles.action}
        />
      </View>
    </View>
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
      paddingBottom: s(32),
      paddingHorizontal: s(20),
    },
    // Design .pp
    subtitle: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginBottom: s(14),
    },
    // Design .card
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(10),
      marginBottom: s(12),
      padding: s(14),
    },
    cardHeader: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
    },
    cardCopy: {
      flex: 1,
      gap: s(2),
    },
    cardName: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(15),
    },
    cardMeta: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    actions: {
      flexDirection: 'row',
      gap: s(8),
    },
    action: {
      flex: 1,
    },
    inlineError: {
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      marginBottom: s(12),
    },
    cardError: {
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
    },
    state: {
      gap: s(10),
      paddingTop: s(24),
    },
    stateTitle: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(18),
      textAlign: 'center',
    },
    stateText: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      textAlign: 'center',
    },
  });
}
