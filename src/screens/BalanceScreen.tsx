import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { BalanceReport, ReportPeriod } from '../api/reports';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { SectionLabel } from '../components/SectionLabel';
import { useBalanceReport } from '../hooks/useBalanceReport';
import type { MainTabParamList } from '../navigation';
import { entryColors, fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatIstDateTime } from '../utils/datetime';
import { formatPaise } from '../utils/money';
import { t } from '../i18n';
import { useTranslation } from 'react-i18next';

type Props = BottomTabScreenProps<MainTabParamList, 'Balance'>;

const PERIODS: ReportPeriod[] = ['today', 'month', 'all'];

// Remembered only while the app is open.
let rememberedPeriod: ReportPeriod = 'month';

function duesLine(report: BalanceReport): string {
  if (report.customersWithDue === 0) return t('balance.noDues');
  return t('balance.customersWithDues', { count: report.customersWithDue });
}

function updatedLabel(generatedAt: string, now: number): string {
  const minutes = Math.floor((now - new Date(generatedAt).getTime()) / 60000);
  return minutes < 1 ? t('common.updatedJustNow') : t('balance.updatedMinutes', { count: minutes });
}

export function BalanceScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  useTranslation();
  const [period, setPeriod] = useState<ReportPeriod>(rememberedPeriod);
  const balance = useBalanceReport(period);
  const { report } = balance;
  const [now, setNow] = useState(() => Date.now());

  // Fresh numbers every time the tab is opened (e.g. after saving an entry).
  // The very first focus is skipped: the hook already loads on mount.
  const reload = useRef(balance.reload);
  reload.current = balance.reload;
  useEffect(() => {
    let firstFocus = true;
    return navigation.addListener('focus', () => {
      if (firstFocus) {
        firstFocus = false;
        return;
      }
      reload.current();
    });
  }, [navigation]);

  // Keeps "Updated X min ago" current; no network involved.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => setNow(Date.now()), [report?.generatedAt]);

  function choosePeriod(next: ReportPeriod) {
    rememberedPeriod = next;
    setPeriod(next);
  }

  function openLedger(customerId: string) {
    navigation.navigate('Customers', { initial: false, params: { customerId }, screen: 'Ledger' });
  }

  const isFirstLoad = !report && balance.status === 'loading';
  const topBalance = report?.topDebtors[0]?.balance ?? 0;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            colors={[palette.accent]}
            onRefresh={balance.refresh}
            refreshing={balance.isRefreshing}
            tintColor={palette.accent}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('balance.title')}
          </Text>
          {report ? <Text style={styles.updated}>{updatedLabel(report.generatedAt, now)}</Text> : null}
        </View>

        <View accessibilityRole="tablist" style={styles.chips}>
          {PERIODS.map((option) => {
            const isActive = option === period;
            return (
              <Pressable
                key={option}
                accessibilityLabel={t(`balance.show.${option}`)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                onPress={() => choosePeriod(option)}
                style={[styles.chip, isActive && styles.chipActive]}
              >
                <Text
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={[styles.chipLabel, isActive && styles.chipLabelActive]}
                >
                  {t(`balance.chip.${option}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {balance.status === 'error' && !report ? (
          <View style={styles.errorState}>
            <Text style={styles.empty}>{balance.error ?? t('balance.loadFailed')}</Text>
            <PrimaryButton label={t('common.tryAgain')} onPress={balance.retry} />
          </View>
        ) : (
          <>
            <View accessible style={styles.totalCard}>
              <Text style={styles.totalLabel}>{t('home.totalDue')}</Text>
              {report ? (
                <>
                  <Text adjustsFontSizeToFit minimumFontScale={0.5} numberOfLines={1} style={styles.totalAmount}>
                    {formatPaise(report.totalDue)}
                  </Text>
                  <Text style={styles.totalSub}>{duesLine(report)}</Text>
                  {report.totalAdvance > 0 ? (
                    <Text style={styles.advance}>
                      {t('balance.advance', { amount: formatPaise(report.totalAdvance) })}
                    </Text>
                  ) : null}
                </>
              ) : (
                <>
                  <View style={[styles.skeleton, styles.skeletonAmount]} />
                  <View style={[styles.skeleton, styles.skeletonLine]} />
                </>
              )}
            </View>

            <View style={styles.monthGrid}>
              <View style={[styles.monthCard, { backgroundColor: palette.accentSoft }]}>
                <View style={styles.monthLabelRow}>
                  <ArrowUpRightIcon color={palette.accentDeep} size={s(14)} strokeWidth={2.6} />
                  <Text style={[styles.monthLabel, { color: palette.accentDeep }]}>{t(`balance.given.${period}`)}</Text>
                </View>
                {report ? (
                  <>
                    <Text
                      adjustsFontSizeToFit
                      minimumFontScale={0.5}
                      numberOfLines={1}
                      style={[styles.monthAmount, { color: palette.accent }]}
                    >
                      {formatPaise(report.given)}
                    </Text>
                    <Text style={[styles.count, { color: palette.accentDeep }]}>
                      {t('balance.entries', { count: report.givenCount })}
                    </Text>
                  </>
                ) : (
                  <View style={[styles.skeleton, styles.skeletonSmall]} />
                )}
              </View>
              <View style={[styles.monthCard, { backgroundColor: palette.tealSoft }]}>
                <View style={styles.monthLabelRow}>
                  <ArrowDownLeftIcon color={palette.tealDark} size={s(14)} strokeWidth={2.6} />
                  <Text style={[styles.monthLabel, { color: palette.tealDark }]}>{t(`balance.received.${period}`)}</Text>
                </View>
                {report ? (
                  <>
                    <Text
                      adjustsFontSizeToFit
                      minimumFontScale={0.5}
                      numberOfLines={1}
                      style={[styles.monthAmount, { color: palette.teal }]}
                    >
                      {formatPaise(report.received)}
                    </Text>
                    <Text style={[styles.count, { color: palette.tealDark }]}>
                      {t('balance.entries', { count: report.receivedCount })}
                    </Text>
                  </>
                ) : (
                  <View style={[styles.skeleton, styles.skeletonSmall]} />
                )}
              </View>
            </View>

            <SectionLabel style={styles.sectionLabel}>{t('balance.whoOwes')}</SectionLabel>
            {isFirstLoad ? (
              <View style={styles.debtors}>
                {[0, 1, 2].map((index) => (
                  <View key={index} style={[styles.skeleton, styles.skeletonRow]} />
                ))}
              </View>
            ) : !report || report.topDebtors.length === 0 ? (
              <Text style={styles.empty}>{t('balance.noDuesNow')}</Text>
            ) : (
              <View style={styles.debtors}>
                {report.topDebtors.map((customer) => (
                  <Pressable
                    key={customer.customerId}
                    accessibilityHint={t('home.openKhata')}
                    accessibilityLabel={t('balance.owesA11y', { amount: formatPaise(customer.balance), name: customer.name })}
                    accessibilityRole="button"
                    onPress={() => openLedger(customer.customerId)}
                    style={({ pressed }) => [styles.debtor, pressed && styles.pressed]}
                  >
                    <View style={styles.debtorRow}>
                      <Text numberOfLines={1} style={styles.debtorName}>
                        {customer.name}
                      </Text>
                      <Text style={styles.debtorAmount}>{formatPaise(customer.balance)}</Text>
                    </View>
                    <View style={styles.track}>
                      <View
                        style={[
                          styles.fill,
                          { width: `${topBalance > 0 ? Math.round((customer.balance / topBalance) * 100) : 0}%` },
                        ]}
                      />
                    </View>
                  </Pressable>
                ))}
              </View>
            )}

            <SectionLabel style={styles.sectionLabel}>{t('balance.recent')}</SectionLabel>
            {isFirstLoad ? (
              <View style={styles.recentList}>
                {[0, 1, 2].map((index) => (
                  <View key={index} style={[styles.skeleton, styles.skeletonRow]} />
                ))}
              </View>
            ) : !report || report.recent.length === 0 ? (
              <Text style={styles.empty}>{t('home.noEntries')}</Text>
            ) : (
              <View style={styles.recentList}>
                {report.recent.map((entry, index) => {
                  const title = entry.type === 'gave' ? t('entry.youGave') : t('entry.youGot');
                  const when = formatIstDateTime(entry.createdAt);
                  return (
                    <Pressable
                      key={entry.id}
                      accessibilityHint={t('home.openKhata')}
                      accessibilityLabel={t('balance.recentA11y', { amount: formatPaise(entry.amount), name: entry.customerName, title, when })}
                      accessibilityRole="button"
                      onPress={() => openLedger(entry.customerId)}
                      style={({ pressed }) => [
                        styles.recentRow,
                        index < report.recent.length - 1 && styles.divider,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.recentCopy}>
                        <Text numberOfLines={1} style={styles.recentName}>
                          {entry.customerName}
                        </Text>
                        <Text numberOfLines={1} style={styles.recentMeta}>
                          {`${title} · ${when}`}
                        </Text>
                      </View>
                      <Text style={[styles.recentAmount, { color: entryColors[entry.type].main }]}>
                        {formatPaise(entry.amount)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        )}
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
      paddingBottom: s(24),
      paddingHorizontal: s(20),
      paddingTop: s(24),
    },
    titleRow: {
      alignItems: 'center',
      columnGap: s(12),
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      minHeight: s(48),
    },
    title: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(28),
      letterSpacing: -0.5,
    },
    updated: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
    },
    chips: {
      flexDirection: 'row',
      gap: s(8),
      marginTop: s(8),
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
    totalCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.hero,
      borderWidth: 1,
      gap: s(2),
      marginTop: s(16),
      paddingHorizontal: s(20),
      paddingVertical: s(18),
    },
    totalLabel: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(14),
    },
    totalAmount: {
      color: palette.accent,
      ...fonts.extraBold,
      fontSize: s.font(38),
      letterSpacing: -1,
    },
    totalSub: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    advance: {
      color: palette.teal,
      ...fonts.semiBold,
      fontSize: s.font(13),
      marginTop: s(2),
    },
    monthGrid: {
      flexDirection: 'row',
      gap: s(12),
      marginTop: s(12),
    },
    monthCard: {
      borderRadius: 18,
      flex: 1,
      gap: s(4),
      paddingHorizontal: s(16),
      paddingVertical: s(14),
    },
    monthLabelRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(4),
    },
    monthLabel: {
      flexShrink: 1,
      ...fonts.semiBold,
      fontSize: s.font(13),
    },
    monthAmount: {
      ...fonts.extraBold,
      fontSize: s.font(24),
    },
    count: {
      ...fonts.regular,
      fontSize: s.font(12),
    },
    sectionLabel: {
      marginTop: s(24),
    },
    debtors: {
      gap: s(14),
      marginTop: s(10),
    },
    debtor: {
      gap: s(6),
    },
    pressed: {
      opacity: 0.6,
    },
    debtorRow: {
      flexDirection: 'row',
      gap: s(12),
      justifyContent: 'space-between',
    },
    debtorName: {
      color: palette.text,
      flexShrink: 1,
      ...fonts.bold,
      fontSize: s.font(15),
    },
    debtorAmount: {
      color: palette.accent,
      ...fonts.extraBold,
      fontSize: s.font(15),
    },
    track: {
      backgroundColor: palette.track,
      borderRadius: 4,
      height: 8,
      overflow: 'hidden',
    },
    fill: {
      backgroundColor: palette.accent,
      borderRadius: 4,
      height: 8,
    },
    recentList: {
      marginTop: s(4),
    },
    recentRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
      justifyContent: 'space-between',
      minHeight: s(56),
      paddingVertical: s(6),
    },
    divider: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
    },
    recentCopy: {
      flexShrink: 1,
      gap: s(1),
    },
    recentName: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(15),
    },
    recentMeta: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    recentAmount: {
      ...fonts.extraBold,
      fontSize: s.font(16),
    },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(15),
      marginTop: s(10),
    },
    errorState: {
      gap: s(12),
      marginTop: s(24),
    },
    skeleton: {
      backgroundColor: palette.track,
      borderRadius: 6,
    },
    skeletonAmount: {
      height: s(38),
      marginVertical: s(4),
      width: '55%',
    },
    skeletonLine: {
      height: s(12),
      width: '40%',
    },
    skeletonSmall: {
      height: s(24),
      width: '70%',
    },
    skeletonRow: {
      height: s(40),
      marginTop: s(8),
    },
  });
}
