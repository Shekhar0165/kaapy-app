import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Avatar } from '../components/Avatar';
import { PlusIcon, SearchIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { useCustomers, type CustomerFilter, type CustomerSummary } from '../hooks/useCustomers';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useShopProfile } from '../hooks/useShopProfile';
import type { CustomersStackParamList } from '../navigation';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { t } from '../i18n';
import { relativeDayShort } from '../utils/datetime';
import { formatPaise } from '../utils/money';

type Props = NativeStackScreenProps<CustomersStackParamList, 'Home'>;

const FAB_HEIGHT = 52;
const FAB_BOTTOM = 16;
const SEARCH_DEBOUNCE_MS = 300;
const SKELETON_ROWS = 6;

const FILTERS: { value: CustomerFilter; labelKey: string; a11yKey: string }[] = [
  { a11yKey: 'home.showAll', labelKey: 'home.filterAll', value: 'all' },
  { a11yKey: 'home.showDue', labelKey: 'home.filterDue', value: 'due' },
  { a11yKey: 'home.showSettled', labelKey: 'home.filterSettled', value: 'settled' },
];

function dueSummary(withDues: number, total: number): string {
  if (total === 0) return t('home.noCustomers');
  if (withDues === 0) return t('home.allSettled');
  return t('home.dueSummary', { count: total, withDues });
}

export function HomeScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  useTranslation();
  const { shopName } = useShopProfile();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const search = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);
  const list = useCustomers({ filter, search });
  const { customers, summary, status } = list;

  const isFiltered = search.length > 0 || filter !== 'all';
  const openLedger = (customerId: string) => navigation.navigate('Ledger', { customerId });
  const addCustomer = () => navigation.navigate('AddCustomer');

  function renderCustomer({ item, index }: { item: CustomerSummary; index: number }) {
    const isLast = index === customers.length - 1;
    const activity = item.lastActivity ? relativeDayShort(item.lastActivity) : t('home.noEntries');
    const rowLabel =
      item.balance > 0
        ? t('home.rowDue', { amount: formatPaise(item.balance), name: item.name })
        : item.balance < 0
          ? t('home.rowAdvance', { amount: formatPaise(item.balance), name: item.name })
          : t('home.rowSettled', { name: item.name });

    return (
      <Pressable
        accessibilityHint={t('home.openKhata')}
        accessibilityLabel={rowLabel}
        accessibilityRole="button"
        onPress={() => openLedger(item.id)}
        style={({ pressed }) => [styles.row, !isLast && styles.rowDivider, pressed && styles.pressed]}
      >
        <Avatar name={item.name} tone={item.tone} />
        <View style={styles.rowCopy}>
          <Text numberOfLines={1} style={styles.rowName}>
            {item.name}
          </Text>
          <Text style={styles.rowDate}>{activity}</Text>
        </View>
        {item.balance === 0 ? (
          <Text style={styles.settled}>{t('home.settled')}</Text>
        ) : (
          <View style={styles.rowAmountColumn}>
            <Text style={[styles.rowAmount, item.balance < 0 && styles.rowAmountAdvance]}>
              {formatPaise(item.balance)}
            </Text>
            <Text style={styles.rowMeta}>{item.balance > 0 ? t('home.due') : t('home.advance')}</Text>
          </View>
        )}
      </Pressable>
    );
  }

  const header = (
    <View>
      <View style={styles.titleBlock}>
        <Text style={styles.eyebrow}>{t('home.eyebrow')}</Text>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.shopName}>
          {shopName}
        </Text>
      </View>

      <View accessible style={styles.totalCard}>
        <Text style={styles.totalLabel}>{t('home.totalDue')}</Text>
        {summary ? (
          <>
            <Text adjustsFontSizeToFit numberOfLines={1} style={styles.totalAmount}>
              {formatPaise(summary.totalDue)}
            </Text>
            <Text style={styles.totalLabel}>
              {dueSummary(summary.customersWithDue, summary.totalCustomers)}
            </Text>
          </>
        ) : (
          <>
            <View style={[styles.skeletonBar, styles.skeletonOnAccent, styles.skeletonAmount]} />
            <View style={[styles.skeletonBar, styles.skeletonOnAccent, styles.skeletonLine]} />
          </>
        )}
      </View>

      <View style={styles.search}>
        <SearchIcon color={palette.muted} size={s(20)} />
        <TextInput
          accessibilityLabel={t('home.searchLabel')}
          autoCorrect={false}
          clearButtonMode="while-editing"
          onChangeText={setQuery}
          placeholder={t('home.searchPlaceholder')}
          placeholderTextColor={palette.placeholder}
          returnKeyType="search"
          style={styles.searchInput}
          value={query}
        />
      </View>

      <View accessibilityRole="tablist" style={styles.chips}>
        {FILTERS.map((option) => {
          const isActive = option.value === filter;
          return (
            <Pressable
              key={option.value}
              accessibilityLabel={t(option.a11yKey)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              onPress={() => setFilter(option.value)}
              style={[styles.chip, isActive && styles.chipActive]}
            >
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={[styles.chipLabel, isActive && styles.chipLabelActive]}
              >
                {t(option.labelKey)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  let emptyState;
  if (status === 'loading') {
    emptyState = (
      <View accessibilityLabel={t('home.loading')} style={styles.skeletonList}>
        {Array.from({ length: SKELETON_ROWS }).map((_, index) => (
          <View key={index} style={[styles.row, styles.rowDivider]}>
            <View style={[styles.skeletonCircle]} />
            <View style={styles.rowCopy}>
              <View style={[styles.skeletonBar, styles.skeletonName]} />
              <View style={[styles.skeletonBar, styles.skeletonDate]} />
            </View>
            <View style={[styles.skeletonBar, styles.skeletonAmountSmall]} />
          </View>
        ))}
      </View>
    );
  } else if (status === 'error') {
    emptyState = (
      <View style={styles.state}>
        <Text style={styles.stateText}>{list.error ?? t('home.loadFailed')}</Text>
        <PrimaryButton label={t('common.tryAgain')} onPress={list.retry} style={styles.stateButton} />
      </View>
    );
  } else if (isFiltered) {
    emptyState = (
      <Text style={styles.stateText}>
        {search ? t('home.noMatch', { search }) : t('home.emptyFilter')}
      </Text>
    );
  } else {
    emptyState = (
      <View style={styles.state}>
        <Text style={styles.stateTitle}>{t('home.emptyTitle')}</Text>
        <Text style={styles.stateText}>{t('home.emptyText')}</Text>
        <PrimaryButton label={t('home.addCustomer')} onPress={addCustomer} style={styles.stateButton} />
      </View>
    );
  }

  const footer = list.isLoadingMore ? (
    <ActivityIndicator accessibilityLabel={t('home.loadingMore')} color={palette.accent} style={styles.footer} />
  ) : list.loadMoreError ? (
    <Pressable accessibilityRole="button" onPress={list.loadMore} style={styles.footer}>
      <Text style={styles.footerError}>{t('home.loadMoreFailed')}</Text>
    </Pressable>
  ) : undefined;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <FlatList
        contentContainerStyle={styles.listContent}
        data={status === 'ready' ? customers : []}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(customer) => customer.id}
        ListEmptyComponent={emptyState}
        ListFooterComponent={footer}
        ListHeaderComponent={header}
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            colors={[palette.accent]}
            onRefresh={list.refresh}
            refreshing={list.isRefreshing}
            tintColor={palette.accent}
          />
        }
        renderItem={renderCustomer}
        showsVerticalScrollIndicator={false}
      />

      <Pressable
        accessibilityLabel={t('home.addCustomer')}
        accessibilityRole="button"
        onPress={addCustomer}
        style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
      >
        <PlusIcon color={palette.onAccent} size={s(20)} strokeWidth={2.4} />
        <Text adjustsFontSizeToFit minimumFontScale={0.7} numberOfLines={1} style={styles.fabLabel}>
          {t('home.addCustomer')}
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    listContent: {
      flexGrow: 1,
      paddingBottom: s(FAB_BOTTOM + FAB_HEIGHT + 24),
      paddingHorizontal: s(20),
      paddingTop: s(24),
    },
    titleBlock: {
      minHeight: s(48),
      justifyContent: 'center',
    },
    eyebrow: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(13),
    },
    shopName: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(22),
      letterSpacing: -0.3,
    },
    totalCard: {
      backgroundColor: palette.accent,
      borderRadius: radius.hero,
      gap: s(4),
      marginTop: s(16),
      padding: s(20),
    },
    totalLabel: {
      color: palette.onAccent,
      ...fonts.medium,
      fontSize: s.font(14),
    },
    totalAmount: {
      color: palette.onAccent,
      ...fonts.extraBold,
      fontSize: s.font(38),
      letterSpacing: -1,
    },
    search: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1.5,
      flexDirection: 'row',
      gap: s(10),
      marginTop: s(16),
      minHeight: s.line(48),
      paddingHorizontal: s(14),
    },
    searchInput: {
      color: palette.text,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(16),
      alignSelf: 'stretch',
      paddingVertical: s(6),
    },
    chips: {
      flexDirection: 'row',
      gap: s(8),
      marginBottom: s(8),
      marginTop: s(12),
    },
    chip: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: s(18),
      borderWidth: 1.5,
      justifyContent: 'center',
      minHeight: s(36),
      paddingHorizontal: s(16),
      paddingVertical: s(4),
    },
    chipActive: {
      backgroundColor: palette.accentSoft,
      borderColor: palette.accent,
    },
    chipLabel: {
      color: palette.muted,
      ...fonts.semiBold,
      fontSize: s.font(14),
    },
    chipLabelActive: {
      color: palette.accent,
      ...fonts.bold,
    },
    row: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
      minHeight: s(64),
      paddingVertical: s(6),
    },
    rowDivider: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
    },
    pressed: {
      opacity: 0.7,
    },
    rowCopy: {
      flex: 1,
      gap: s(2),
    },
    rowName: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(16),
    },
    rowDate: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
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
      color: palette.accent,
      ...fonts.extraBold,
      fontSize: s.font(17),
    },
    rowAmountAdvance: {
      color: palette.teal,
    },
    settled: {
      color: palette.teal,
      ...fonts.bold,
      fontSize: s.font(15),
    },
    skeletonList: {
      opacity: 0.9,
    },
    skeletonBar: {
      backgroundColor: palette.track,
      borderRadius: 6,
      height: s(12),
    },
    skeletonOnAccent: {
      backgroundColor: 'rgba(255,255,255,0.25)',
    },
    skeletonAmount: {
      height: s(36),
      marginVertical: s(4),
      width: '55%',
    },
    skeletonLine: {
      width: '45%',
    },
    skeletonCircle: {
      backgroundColor: palette.track,
      borderRadius: s(21),
      height: s(42),
      width: s(42),
    },
    skeletonName: {
      width: '60%',
    },
    skeletonDate: {
      height: s(10),
      width: '30%',
    },
    skeletonAmountSmall: {
      width: s(56),
    },
    state: {
      alignItems: 'center',
      gap: s(12),
      paddingTop: s(32),
    },
    stateTitle: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(18),
    },
    stateText: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      lineHeight: s.line(22),
      paddingVertical: s(8),
      textAlign: 'center',
    },
    stateButton: {
      alignSelf: 'stretch',
    },
    footer: {
      alignItems: 'center',
      paddingVertical: s(16),
    },
    footerError: {
      color: palette.accent,
      ...fonts.semiBold,
      fontSize: s.font(14),
      textAlign: 'center',
    },
    fab: {
      alignItems: 'center',
      backgroundColor: palette.text,
      borderRadius: s(FAB_HEIGHT) / 2,
      bottom: s(FAB_BOTTOM),
      elevation: 6,
      flexDirection: 'row',
      gap: s(8),
      maxWidth: '80%',
      minHeight: s(FAB_HEIGHT),
      paddingHorizontal: s(20),
      paddingVertical: s(8),
      position: 'absolute',
      right: s(20),
      shadowColor: palette.text,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.25,
      shadowRadius: 8,
    },
    fabLabel: {
      color: palette.onAccent,
      flexShrink: 1,
      ...fonts.bold,
      fontSize: s.font(16),
    },
  });
}
