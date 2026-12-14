import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeIn, motion, ScalePressable } from '../animations/motion';
import type { BalanceReport, ReportPeriod } from '../api/reports';
import { fetchWithdrawals, type WithdrawalList } from '../api/withdrawals';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from '../components/icons';
import { PrimaryButton } from '../components/PrimaryButton';
import { ScreenHeader } from '../components/ScreenHeader';
import { SectionLabel } from '../components/SectionLabel';
import { useBalanceReport } from '../hooks/useBalanceReport';
import type { MainTabParamList } from '../navigation';
import { entryColors, fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatIstDateTime } from '../utils/datetime';
import { formatPaise } from '../utils/money';
import { t } from '../i18n';
import { shopEntryTitle } from '../utils/entryText';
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
  // Money Kaapy holds for the shop (online and wallet payments). Hidden if it can't load.
  const [payout, setPayout] = useState<WithdrawalList | null>(null);
  const loadPayout = useRef(() => {
    fetchWithdrawals()
      .then(setPayout)
      .catch(() => undefined);
  }).current;
  useEffect(loadPayout, [loadPayout]);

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
      loadPayout();
    });
  }, [loadPayout, navigation]);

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

  function openWithdraw() {
    navigation.navigate('Profile', { initial: false, screen: 'Withdraw' });
  }

  function refresh() {
    loadPayout();
    balance.refresh();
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
            onRefresh={refresh}
            refreshing={balance.isRefreshing}
            tintColor={palette.accent}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <FadeIn distance={12}>
          <ScreenHeader
            right={report ? <Text style={styles.updated}>{updatedLabel(report.generatedAt, now)}</Text> : null}
            title={t('balance.title')}
          />
        </FadeIn>

        <FadeIn delay={motion.stagger} distance={12}>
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
                style={({ pressed }) => [styles.chip, isActive && styles.chipActive, pressed && styles.pressed]}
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
        </FadeIn>

        {balance.status === 'error' && !report ? (
          <View style={styles.errorState}>
            <Text style={styles.empty}>{balance.error ?? t('balance.loadFailed')}</Text>
            <PrimaryButton label={t('common.tryAgain')} onPress={balance.retry} />
          </View>
        ) : (
          <>
            <FadeIn delay={motion.stagger} from="scale">
            <View accessible style={styles.hero}>
              <Text style={styles.heroLabel}>{t('home.totalDue')}</Text>
              {report ? (
                <>
                  <Text adjustsFontSizeToFit minimumFontScale={0.5} numberOfLines={1} style={styles.heroAmount}>
                    {formatPaise(report.totalDue)}
                  </Text>
                  <View style={styles.pills}>
                    <View style={styles.pill}>
                      <Text style={styles.pillText}>{duesLine(report)}</Text>
                    </View>
                    {report.totalAdvance > 0 ? (
                      <View style={styles.pill}>
                        <Text style={styles.pillText}>
                          {t('balance.advance', { amount: formatPaise(report.totalAdvance) })}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </>
              ) : (
                <>
                  <View style={[styles.skeleton, styles.skeletonOnAccent, styles.skeletonAmount]} />
                  <View style={[styles.skeleton, styles.skeletonOnAccent, styles.skeletonLine]} />
                </>
              )}
            </View>
            </FadeIn>

            {payout ? (
              <FadeIn delay={motion.stagger * 2} distance={12}>
                <View style={styles.payout}>
                  <View accessible style={styles.payoutCopy}>
                    <Text style={styles.payoutLabel}>{t('withdraw.canWithdraw')}</Text>
                    <Text adjustsFontSizeToFit numberOfLines={1} style={styles.payoutAmount}>
                      {formatPaise(payout.available)}
                    </Text>
                    <Text style={styles.count}>
                      {payout.balance < 0
                        ? t('withdraw.owesKaapy', { amount: formatPaise(-payout.balance) })
                        : payout.pendingTotal > 0
                          ? t('withdraw.pending', { amount: formatPaise(payout.pendingTotal) })
                          : t('withdraw.balanceNote')}
                    </Text>
                  </View>
                  <PrimaryButton
                    color={palette.gold}
                    label={t('withdraw.withdraw')}
                    onPress={openWithdraw}
                    style={styles.payoutButton}
                    textColor={palette.onGold}
                  />
                </View>
              </FadeIn>
            ) : null}

            <FadeIn delay={motion.stagger * 2} distance={12}>
            <View style={styles.monthGrid}>
              <View style={styles.monthCard}>
                <View style={styles.monthLabelRow}>
                  <ArrowUpRightIcon color={palette.muted} size={s(14)} strokeWidth={2.6} />
                  <Text style={styles.monthLabel}>{t(`balance.given.${period}`)}</Text>
                </View>
                {report ? (
                  <>
                    <Text
                      adjustsFontSizeToFit
                      minimumFontScale={0.5}
                      numberOfLines={1}
                      style={[styles.monthAmount, { color: palette.due }]}
                    >
                      {formatPaise(report.given)}
                    </Text>
                    <Text style={styles.count}>
                      {t('balance.entries', { count: report.givenCount })}
                    </Text>
                  </>
                ) : (
                  <View style={[styles.skeleton, styles.skeletonSmall]} />
                )}
              </View>
              <View style={styles.monthCard}>
                <View style={styles.monthLabelRow}>
                  <ArrowDownLeftIcon color={palette.muted} size={s(14)} strokeWidth={2.6} />
                  <Text style={styles.monthLabel}>{t(`balance.received.${period}`)}</Text>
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
                    <Text style={styles.count}>
                      {t('balance.entries', { count: report.receivedCount })}
                    </Text>
                  </>
                ) : (
                  <View style={[styles.skeleton, styles.skeletonSmall]} />
                )}
              </View>
            </View>
            </FadeIn>

            <FadeIn delay={motion.stagger * 3} distance={12}>
            <View style={styles.card}>
              <SectionLabel>{t('balance.whoOwes')}</SectionLabel>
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
                  {report.topDebtors.map((customer, index) => (
                    <FadeIn key={customer.customerId} delay={Math.min(index, 8) * motion.stagger} distance={10}>
                    <ScalePressable
                      accessibilityHint={t('home.openKhata')}
                      accessibilityLabel={t('balance.owesA11y', { amount: formatPaise(customer.balance), name: customer.name })}
                      accessibilityRole="button"
                      onPress={() => openLedger(customer.customerId)}
                      scaleTo={0.98}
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
                    </ScalePressable>
                    </FadeIn>
                  ))}
                </View>
              )}
            </View>
            </FadeIn>

            <FadeIn delay={motion.stagger * 4} distance={12}>
            <View style={styles.card}>
              <SectionLabel>{t('balance.recent')}</SectionLabel>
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
                    const title = shopEntryTitle(entry.type);
                    const when = formatIstDateTime(entry.createdAt);
                    return (
                      <FadeIn key={entry.id} delay={Math.min(index, 8) * motion.stagger} distance={10}>
                      <ScalePressable
                        accessibilityHint={t('home.openKhata')}
                        accessibilityLabel={t('balance.recentA11y', { amount: formatPaise(entry.amount), name: entry.customerName, title, when })}
                        accessibilityRole="button"
                        onPress={() => openLedger(entry.customerId)}
                        scaleTo={0.98}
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
                      </ScalePressable>
                      </FadeIn>
                    );
                  })}
                </View>
              )}
            </View>
            </FadeIn>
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
    },
    updated: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
    },
    chips: {
      flexDirection: 'row',
      gap: s(8),
      marginBottom: s(12),
    },
    chip: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.pill,
      borderWidth: 1,
      justifyContent: 'center',
      paddingHorizontal: s(14),
      paddingVertical: s(7),
    },
    chipActive: {
      backgroundColor: palette.accentSoft,
      borderColor: palette.accent,
    },
    chipLabel: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(13),
    },
    chipLabelActive: {
      color: palette.accent,
    },
    // Design .hero
    hero: {
      backgroundColor: palette.accent,
      borderRadius: radius.hero,
      marginBottom: s(12),
      padding: s(18),
    },
    heroLabel: {
      color: palette.onAccent,
      ...fonts.medium,
      fontSize: s.font(14),
      opacity: 0.85,
    },
    heroAmount: {
      color: palette.onAccent,
      ...fonts.extraBold,
      fontSize: s.font(38),
      marginBottom: s(8),
      marginTop: s(2),
    },
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: s(6),
    },
    pill: {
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
    // The Kaapy balance: a white card, gold Withdraw on the right.
    payout: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.gold,
      borderRadius: radius.card,
      borderWidth: 1,
      flexDirection: 'row',
      gap: s(12),
      marginBottom: s(12),
      padding: s(14),
    },
    payoutCopy: {
      flex: 1,
      gap: s(2),
    },
    payoutLabel: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(13),
    },
    payoutAmount: {
      color: palette.teal,
      ...fonts.extraBold,
      fontSize: s.font(24),
    },
    payoutButton: {
      minHeight: s(44),
      paddingHorizontal: s(18),
    },
    monthGrid: {
      flexDirection: 'row',
      gap: s(10),
      marginBottom: s(12),
    },
    monthCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      flex: 1,
      gap: s(2),
      padding: s(14),
    },
    monthLabelRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(4),
    },
    monthLabel: {
      color: palette.muted,
      flexShrink: 1,
      ...fonts.regular,
      fontSize: s.font(13),
    },
    monthAmount: {
      ...fonts.bold,
      fontSize: s.font(20),
    },
    count: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
    },
    // Design .card
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      marginBottom: s(12),
      padding: s(14),
    },
    debtors: {
      gap: s(14),
      marginTop: s(12),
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
      ...fonts.semiBold,
      fontSize: s.font(15),
    },
    debtorAmount: {
      color: palette.due,
      ...fonts.bold,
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
      marginTop: s(2),
    },
    // Design .r
    recentRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(12),
      justifyContent: 'space-between',
      paddingVertical: s(12),
    },
    divider: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
    },
    recentCopy: {
      flexShrink: 1,
      gap: s(2),
    },
    recentName: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(15),
    },
    recentMeta: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(12),
    },
    recentAmount: {
      ...fonts.bold,
      fontSize: s.font(15),
    },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      marginTop: s(10),
    },
    errorState: {
      gap: s(12),
      marginTop: s(12),
    },
    skeleton: {
      backgroundColor: palette.track,
      borderRadius: 6,
    },
    skeletonOnAccent: {
      backgroundColor: 'rgba(255,255,255,0.25)',
    },
    skeletonAmount: {
      height: s(38),
      marginBottom: s(8),
      marginTop: s(2),
      width: '55%',
    },
    skeletonLine: {
      height: s(22),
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
