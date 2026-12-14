import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../../api/errors';
import { Avatar } from '../../components/Avatar';
import { ChevronRightIcon, PhoneIcon, ScanIcon } from '../../components/icons';
import { KaapyCreditCard } from '../../components/KaapyCreditCard';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { fetchKhatas, type Khata, type KhataList } from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import type { CustomerTabParamList, RootStackParamList } from '../../navigation';
import { fonts, palette, radius } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { relativeDayShort } from '../../utils/datetime';
import { formatPaise } from '../../utils/money';
import { FadeIn, motion, ScalePressable } from '../../animations/motion';
import { balanceText } from './CustomerHomeScreen';

type Props = CompositeScreenProps<
  BottomTabScreenProps<CustomerTabParamList, 'Khatas'>,
  NativeStackScreenProps<RootStackParamList>
>;

/**
 * Every khata the customer has, at any shop: what they owe in total, then one
 * row per shop (most recent entry first). Empty until a shop accepts a request.
 */
export function CustomerKhatasScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { dataVersion } = useCustomerSession();
  const [list, setList] = useState<KhataList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setList(await fetchKhatas());
      setError(null);
    } catch (loadError) {
      setError(friendlyErrorMessage(loadError, 'customerHome.loadFailed'));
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

  const title = <ScreenHeader title={t('customerKhatas.title')} />;

  if (!list) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <View style={styles.content}>
          {title}
          {error ? (
            <View style={styles.errorState}>
              <Text style={styles.empty}>{error}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={refresh} />
            </View>
          ) : (
            <ActivityIndicator accessibilityLabel={t('common.loading')} color={palette.accent} style={styles.loading} />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const header = (
    <View>
      {title}
      {list.needsPhone ? (
        <View style={styles.phoneCard}>
          <View style={styles.phoneIcon}>
            <PhoneIcon color={palette.accent} size={s(20)} />
          </View>
          <Text style={styles.phoneTitle}>{t('customerHome.needsPhoneTitle')}</Text>
          <Text style={styles.phoneBody}>{t('customerHome.needsPhoneBody')}</Text>
          <PrimaryButton label={t('customerHome.addPhone')} onPress={() => navigation.navigate('CustomerPhone')} />
        </View>
      ) : list.items.length > 0 ? (
        <FadeIn from="scale" style={styles.hero}>
          <View accessible>
            <Text style={styles.heroLabel}>{t('customerHome.totalDue')}</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={styles.heroAmount}>
              {formatPaise(list.totalDue)}
            </Text>
            {list.totalAdvance > 0 ? (
              <View style={styles.pill}>
                <Text style={styles.pillText}>
                  {t('customerHome.totalAdvance', { amount: formatPaise(list.totalAdvance) })}
                </Text>
              </View>
            ) : null}
          </View>
          {/* Gold on the green hero: pay Kaapy online, split across what is owed. */}
          <PrimaryButton
            color={palette.gold}
            label={t('customerKhatas.pay')}
            onPress={() => navigation.navigate('CustomerPay')}
            style={styles.payButton}
            textColor={palette.onGold}
          />
        </FadeIn>
      ) : null}
      <FadeIn delay={motion.stagger}>
        <KaapyCreditCard credit={list.credit} onPay={() => navigation.navigate('CustomerPay')} />
      </FadeIn>
      {error ? <Text style={styles.inlineError}>{error}</Text> : null}
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <FlatList
        contentContainerStyle={styles.content}
        data={list.items}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          list.needsPhone ? undefined : (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>{t('customerKhatas.emptyTitle')}</Text>
              <Text style={styles.empty}>{t('customerKhatas.emptyText')}</Text>
              <PrimaryButton
                icon={<ScanIcon color={palette.onAccent} size={s(20)} />}
                label={t('customerKhatas.scan')}
                onPress={() => navigation.navigate('CustomerScan')}
              />
            </View>
          )
        }
        ListHeaderComponent={header}
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={refresh} refreshing={isRefreshing} tintColor={palette.accent} />
        }
        renderItem={({ item, index }) => (
          <FadeIn delay={(Math.min(index, 8) + 2) * motion.stagger} distance={10}>
            <KhataRow
              khata={item}
              onPress={() => navigation.navigate('CustomerKhata', { khataId: item.id })}
              s={s}
              styles={styles}
            />
          </FadeIn>
        )}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

function KhataRow({
  khata,
  onPress,
  s,
  styles,
}: {
  khata: Khata;
  onPress: () => void;
  s: Scale;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation();
  const owes = khata.balance > 0;
  const status = balanceText(khata.balance, t);
  const when = khata.lastEntryAt ? t('customerHome.lastEntry', { when: relativeDayShort(khata.lastEntryAt) }) : null;

  return (
    <ScalePressable
      accessibilityLabel={[khata.shopName, khata.shopCity, `${status} ${formatPaise(khata.balance)}`, when]
        .filter(Boolean)
        .join('. ')}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Avatar fontSize={18} name={khata.shopName} size={40} tone={owes ? 'accent' : 'teal'} />
      <View style={styles.rowCopy}>
        <Text numberOfLines={1} style={styles.rowTitle}>
          {khata.shopName}
        </Text>
        {khata.shopCity || when ? (
          <Text numberOfLines={1} style={styles.rowMeta}>
            {[khata.shopCity, when].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
      <View style={styles.rowAmountColumn}>
        <Text style={[styles.rowAmount, { color: owes ? palette.due : palette.teal }]}>
          {formatPaise(khata.balance)}
        </Text>
        <Text style={styles.rowStatus}>{status}</Text>
      </View>
      <ChevronRightIcon color={palette.muted} size={s(18)} />
    </ScalePressable>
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
      paddingBottom: s(24),
      paddingHorizontal: s(20),
    },
    // The board's green "You owe in total" hero.
    hero: {
      backgroundColor: palette.accent,
      borderRadius: radius.hero,
      marginBottom: s(12),
      padding: s(18),
    },
    heroLabel: {
      color: 'rgba(255,255,255,0.85)',
      ...fonts.medium,
      fontSize: s.font(14),
    },
    heroAmount: {
      color: palette.onAccent,
      ...fonts.extraBold,
      fontSize: s.font(38),
      marginBottom: s(8),
      marginTop: s(2),
    },
    pill: {
      alignSelf: 'flex-start',
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderRadius: radius.pill,
      paddingHorizontal: s(10),
      paddingVertical: s(5),
    },
    pillText: {
      color: palette.onAccent,
      ...fonts.medium,
      fontSize: s.font(12),
    },
    payButton: {
      marginTop: s(14),
    },
    row: {
      alignItems: 'center',
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      paddingVertical: s(12),
    },
    pressed: {
      opacity: 0.7,
    },
    rowCopy: {
      flex: 1,
      gap: s(2),
    },
    rowTitle: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
    },
    rowMeta: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
    },
    rowAmountColumn: {
      alignItems: 'flex-end',
      gap: s(2),
    },
    rowAmount: {
      ...fonts.bold,
      fontSize: s.font(15),
    },
    rowStatus: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
    },
    emptyState: {
      gap: s(10),
      paddingTop: s(24),
    },
    emptyTitle: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(20),
      textAlign: 'center',
    },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginBottom: s(14),
      textAlign: 'center',
    },
    inlineError: {
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      marginBottom: s(12),
    },
    loading: {
      marginTop: s(32),
    },
    errorState: {
      gap: s(12),
      paddingTop: s(16),
    },
    phoneCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(8),
      marginBottom: s(12),
      padding: s(14),
    },
    phoneIcon: {
      alignItems: 'center',
      backgroundColor: palette.accentSoft,
      borderRadius: s(20),
      height: s(40),
      justifyContent: 'center',
      width: s(40),
    },
    phoneTitle: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(17),
    },
    phoneBody: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginBottom: s(6),
    },
  });
}
