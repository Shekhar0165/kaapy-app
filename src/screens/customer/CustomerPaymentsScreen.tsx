import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../../api/errors';
import { FadeIn, motion, ScalePressable } from '../../animations/motion';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Bone, Skeleton } from '../../components/Skeleton';
import { fetchPayments, type Payment } from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import { t } from '../../i18n';
import type { RootStackParamList } from '../../navigation';
import { fonts, palette, radius } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { formatIstDateTime } from '../../utils/datetime';
import { formatPaise } from '../../utils/money';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerPayments'>;

/** Where a payment went, in one line: "Kaapy ₹100 · Sharma Store ₹50 · Wallet ₹150". */
export function paymentSplitLine(payment: {
  allocation: { kaapyDebt: number; shops: { shopName: string; amount: number }[]; wallet: number } | null;
}): string | null {
  const split = payment.allocation;
  if (!split) return null;
  const parts = [
    split.kaapyDebt > 0 ? t('payments.splitKaapy', { amount: formatPaise(split.kaapyDebt) }) : null,
    ...split.shops
      .filter((shop) => shop.amount > 0)
      .map((shop) => t('payments.splitShop', { amount: formatPaise(shop.amount), shop: shop.shopName })),
    split.wallet > 0 ? t('payments.splitWallet', { amount: formatPaise(split.wallet) }) : null,
  ];
  const line = parts.filter(Boolean).join(' · ');
  return line || null;
}

const SKELETON_ROWS = 6;

/** The customer's online payments, newest first (the latest 50). */
export function CustomerPaymentsScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t: translate } = useTranslation();
  const { dataVersion } = useCustomerSession();
  const [items, setItems] = useState<Payment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await fetchPayments());
      setError(null);
    } catch (failure) {
      setError(friendlyErrorMessage(failure, 'payments.loadFailed'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  async function refresh() {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <FlatList
        contentContainerStyle={styles.content}
        data={items ?? []}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          items ? (
            <Text style={styles.empty}>{translate('payments.empty')}</Text>
          ) : error ? (
            <View style={styles.errorState}>
              <Text style={styles.empty}>{error}</Text>
              <PrimaryButton label={translate('common.tryAgain')} onPress={refresh} />
            </View>
          ) : (
            <Skeleton label={translate('common.loading')}>
              {/* Payment rows: date, split and status pill on the left, amount on the right. */}
              {Array.from({ length: SKELETON_ROWS }).map((_, index) => (
                <View key={index} style={[styles.row, index < SKELETON_ROWS - 1 && styles.divider]}>
                  <View style={styles.skeletonCopy}>
                    <Bone width="55%" />
                    <Bone height={10} width="75%" />
                    <Bone height={18} round={9} width={s(56)} />
                  </View>
                  <Bone width={s(60)} />
                </View>
              ))}
            </Skeleton>
          )
        }
        ListHeaderComponent={<ScreenHeader onBack={navigation.goBack} title={translate('payments.title')} />}
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={refresh} refreshing={isRefreshing} tintColor={palette.accent} />
        }
        renderItem={({ item, index }) => (
          <FadeIn delay={Math.min(index, 8) * motion.stagger} distance={10}>
            <PaymentRow
              onPress={item.ref ? () => navigation.navigate('TransactionDetails', { ref: item.ref! }) : undefined}
              payment={item}
            />
          </FadeIn>
        )}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

/** One payment: when, where the money went, the amount and a status pill. onPress opens its details. */
export function PaymentRow({ payment, isLast, onPress }: { payment: Payment; isLast?: boolean; onPress?: () => void }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t: translate } = useTranslation();
  const when = formatIstDateTime(payment.paidAt ?? payment.createdAt);
  const split = paymentSplitLine(payment);
  const status = translate(`payments.status.${payment.status}`);
  const paid = payment.status === 'paid';
  const label = [formatPaise(payment.amount), status, when, split].filter(Boolean).join('. ');
  const content = (
    <>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{when}</Text>
        {split ? <Text style={styles.rowMeta}>{split}</Text> : null}
        <Text
          style={[
            styles.status,
            paid ? styles.statusPaid : payment.status === 'failed' ? styles.statusFailed : styles.statusWaiting,
          ]}
        >
          {status}
        </Text>
      </View>
      <Text style={[styles.rowAmount, { color: paid ? palette.teal : palette.muted }]}>{formatPaise(payment.amount)}</Text>
    </>
  );
  if (onPress) {
    return (
      <ScalePressable
        accessibilityLabel={label}
        accessibilityRole="button"
        onPress={onPress}
        scaleTo={0.98}
        style={({ pressed }) => [styles.row, !isLast && styles.divider, pressed && styles.pressed]}
      >
        {content}
      </ScalePressable>
    );
  }
  return (
    <View accessibilityLabel={label} accessible style={[styles.row, !isLast && styles.divider]}>
      {content}
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(24), paddingHorizontal: s(20) },
    // Design board .r: date and split left, green amount right.
    row: { alignItems: 'center', flexDirection: 'row', gap: s(12), paddingVertical: s(12) },
    divider: { borderBottomColor: palette.border, borderBottomWidth: 1 },
    pressed: { opacity: 0.75 },
    rowCopy: { flex: 1, gap: s(2) },
    rowTitle: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15) },
    rowMeta: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(17) },
    rowAmount: { ...fonts.bold, fontSize: s.font(15) },
    // Design board .st status pill.
    status: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      ...fonts.bold,
      fontSize: s.font(13),
      marginTop: s(4),
      overflow: 'hidden',
      paddingHorizontal: s(9),
      paddingVertical: s(3),
    },
    statusPaid: { backgroundColor: palette.accentSoft, color: palette.accent },
    statusWaiting: { backgroundColor: palette.goldSoft, color: palette.onGold },
    statusFailed: { backgroundColor: palette.dangerSoft, color: palette.danger },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      paddingVertical: s(24),
      textAlign: 'center',
    },
    errorState: { gap: s(12), paddingTop: s(16) },
    skeletonCopy: { flex: 1, gap: s(7) },
  });
}
