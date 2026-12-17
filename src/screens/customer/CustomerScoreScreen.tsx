import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { friendlyErrorMessage } from '../../api/errors';
import { FadeIn, motion } from '../../animations/motion';
import { ArrowDownLeftIcon, ArrowUpRightIcon, CheckIcon, ClockIcon } from '../../components/icons';
import {
  BandPill,
  formatDelta,
  hasOpenDue,
  overdueText,
  periodMonth,
  ScoreGauge,
  scoreEventText,
  StatementProgress,
  statementLastDay,
} from '../../components/KaapyScoreCard';
import { PrimaryButton } from '../../components/PrimaryButton';
import { ScreenHeader } from '../../components/ScreenHeader';
import { SectionLabel } from '../../components/SectionLabel';
import { Bone, Skeleton } from '../../components/Skeleton';
import { fetchScore, type KaapyScore, type LimitProgress, type ScoreEvent, type ScoreStatement } from '../../customer/api';
import { useCustomerSession } from '../../customer/CustomerSession';
import type { RootStackParamList } from '../../navigation';
import { fonts, palette, radius } from '../../theme/theme';
import { useScale, type Scale } from '../../theme/useScale';
import { formatIstDayMonth } from '../../utils/datetime';
import { formatPaise } from '../../utils/money';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerScore'>;

const RULES = ['start', 'statement', 'onTime', 'late', 'partial', 'recover', 'limit'] as const;

const EVENT_COLORS: Record<ScoreEvent['type'], { main: string; soft: string }> = {
  late: { main: palette.danger, soft: palette.dangerSoft },
  on_time: { main: palette.accent, soft: palette.accentSoft },
  good_cycle: { main: palette.accent, soft: palette.accentSoft },
  partial: { main: palette.onGold, soft: palette.goldSoft },
  recovered: { main: palette.accent, soft: palette.accentSoft },
};

/**
 * The customer's Kaapy score: the gauge, how it works, this month's statement
 * and every change, newest first. Refreshes on focus (a payment can change it).
 */
export function CustomerScoreScreen({ navigation }: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const { dataVersion } = useCustomerSession();
  const [score, setScore] = useState<KaapyScore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setScore(await fetchScore());
      setError(null);
    } catch (failure) {
      setError(friendlyErrorMessage(failure, 'score.loadFailed'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, dataVersion]);

  // Back from Pay (or anywhere): the score may have changed.
  useEffect(() => {
    let firstFocus = true;
    return navigation.addListener('focus', () => {
      if (firstFocus) {
        firstFocus = false;
        return;
      }
      load();
    });
  }, [load, navigation]);

  async function refresh() {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }

  const canPay = score ? Boolean(score.overdue) || hasOpenDue(score.current) && score.current.paid < score.current.due : false;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl colors={[palette.accent]} onRefresh={refresh} refreshing={isRefreshing} tintColor={palette.accent} />
        }
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader onBack={navigation.goBack} title={t('score.title')} />

        {!score ? (
          error ? (
            <View style={styles.errorState}>
              <Text style={styles.empty}>{error}</Text>
              <PrimaryButton label={t('common.tryAgain')} onPress={refresh} />
            </View>
          ) : (
            <Skeleton label={t('common.loading')}>
              {/* The gauge and band, then this month's statement and how the score works. */}
              <View style={styles.hero}>
                <Bone height={120} round={110} style={styles.skeletonGauge} width={s(220)} />
                <Bone height={22} round={11} width={s(80)} />
              </View>
              <Bone height={11} style={styles.skeletonLabel} width="35%" />
              <View style={styles.card}>
                <View style={styles.statementHead}>
                  <View style={styles.skeletonGrow}>
                    <Bone height={15} width="55%" />
                  </View>
                  <Bone height={18} round={9} width={s(56)} />
                </View>
                <Bone height={28} width="40%" />
                {[0, 1, 2].map((index) => (
                  <View key={index} style={styles.kv}>
                    <Bone width="40%" />
                    <Bone width={s(56)} />
                  </View>
                ))}
              </View>
              <Bone height={11} style={styles.skeletonLabel} width="40%" />
              <View style={styles.card}>
                {[0, 1, 2, 3].map((index) => (
                  <Bone height={13} key={index} width={index === 3 ? '60%' : '100%'} />
                ))}
              </View>
            </Skeleton>
          )
        ) : (
          <>
            <FadeIn
              accessible
              from="scale"
              style={styles.hero}
            >
              <ScoreGauge band={score.band} max={score.max} score={score.score} size={s(220)} />
              <BandPill band={score.band} />
              {score.overdue ? <Text style={styles.overdue}>{overdueText(score.overdue)}</Text> : null}
            </FadeIn>

            {error ? <Text style={styles.inlineError}>{error}</Text> : null}

            {canPay ? (
              <PrimaryButton label={t('score.pay')} onPress={() => navigation.navigate('CustomerPay')} style={styles.pay} />
            ) : null}

            {score.limit ? (
              <FadeIn delay={motion.stagger} distance={10}>
                <SectionLabel style={styles.sectionLabel}>{t('score.limit.title')}</SectionLabel>
                <LimitBlock limit={score.limit} />
              </FadeIn>
            ) : null}

            <FadeIn delay={motion.stagger} distance={10}>
              <SectionLabel style={styles.sectionLabel}>{t('score.statementTitle')}</SectionLabel>
              {score.current ? (
                <StatementBlock statement={score.current} />
              ) : (
                <Text style={styles.cardNote}>{t('score.noStatement')}</Text>
              )}
            </FadeIn>

            <FadeIn delay={motion.stagger * 2} distance={10}>
              <SectionLabel style={styles.sectionLabel}>{t('score.howTitle')}</SectionLabel>
              <View style={styles.card}>
                {RULES.map((rule) => (
                  <View key={rule} style={styles.rule}>
                    <View style={styles.ruleDot} />
                    <Text style={styles.ruleText}>{t(`score.rules.${rule}`)}</Text>
                  </View>
                ))}
              </View>
            </FadeIn>

            <SectionLabel style={styles.sectionLabel}>{t('score.historyTitle')}</SectionLabel>
            {score.events.length === 0 ? (
              <Text style={styles.empty}>{t('score.empty')}</Text>
            ) : (
              score.events.map((event, index) => (
                <FadeIn delay={Math.min(index, 8) * motion.stagger} distance={10} key={event.id}>
                  <ScoreEventRow event={event} isLast={index === score.events.length - 1} />
                </FadeIn>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * The credit limit: now and at most, what the next step needs (ticked when
 * met), the repayment running now and the last few changes.
 */
function LimitBlock({ limit }: { limit: LimitProgress }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  return (
    <View style={styles.card}>
      <View accessible style={styles.statementHead}>
        <Text style={styles.statementTotal}>{t('score.limit.now', { amount: formatPaise(limit.limit) })}</Text>
        <Text style={styles.limitMax}>{t('score.limit.max', { amount: formatPaise(limit.max) })}</Text>
      </View>
      {limit.next ? (
        <>
          <Text style={styles.statementTitle}>{t('score.limit.next', { amount: formatPaise(limit.next.limit) })}</Text>
          <Text style={styles.cardNote}>{t('score.limit.nextHint')}</Text>
          {limit.next.requirements.map((item) => (
            <View accessible key={item.key} style={styles.rule}>
              <View style={[styles.need, item.ok ? styles.needMet : null]}>
                {item.ok ? <CheckIcon color={palette.accent} size={s(12)} /> : null}
              </View>
              <Text style={[styles.ruleText, item.ok ? styles.needMetText : null]}>
                {t(`score.limit.needs.${item.key}`, { have: item.have, need: item.need })}
              </Text>
            </View>
          ))}
        </>
      ) : (
        <Text style={styles.cardNote}>{t('score.limit.atMax')}</Text>
      )}
      {limit.frozenCycles > 0 ? <Text style={styles.limitNote}>{t('score.limit.frozen', { n: limit.frozenCycles })}</Text> : null}
      {limit.cycle ? (
        <Text style={styles.limitNote}>
          {t('score.limit.cycle', { date: formatIstDayMonth(limit.cycle.payBy), minUse: formatPaise(limit.cycle.minUse) })}
        </Text>
      ) : null}
      {limit.history.length > 0 ? (
        <>
          <Text style={[styles.statementTitle, styles.limitHistoryTitle]}>{t('score.limit.historyTitle')}</Text>
          {limit.history.slice(0, 5).map((change) => (
            <View accessible key={change.id} style={styles.kv}>
              <Text style={[styles.kvLabel, styles.limitReason]}>
                {t(`score.limit.reason.${change.reason}`)} · {formatIstDayMonth(change.createdAt)}
              </Text>
              <Text style={[styles.kvValue, change.after > change.before ? styles.limitUp : change.after < change.before ? styles.limitDown : null]}>
                {t('score.limit.change', { after: formatPaise(change.after), before: formatPaise(change.before) })}
              </Text>
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

/** The latest statement: what it is for, the amounts, and (while open) the progress. */
function StatementBlock({ statement }: { statement: ScoreStatement }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const open = statement.outcome === 'open';
  const left = Math.max(0, statement.due - statement.paid);
  const rows: [string, string][] = [
    [t('score.statementShops'), formatPaise(statement.shopsDue)],
    [t('score.statementKaapy'), formatPaise(statement.kaapyDue)],
    [t('score.statementPaid'), formatPaise(statement.paid)],
    ...(open && left > 0 ? ([[t('score.statementLeft'), formatPaise(left)]] as [string, string][]) : []),
    ...(open && statement.due > 0 ? ([[t('score.statementDueBy'), statementLastDay(statement)]] as [string, string][]) : []),
  ];
  return (
    <View accessible style={styles.card}>
      <View style={styles.statementHead}>
        <Text style={styles.statementTitle}>{t('score.statementPeriod', { month: periodMonth(statement.period) })}</Text>
        <Text style={[styles.outcome, statement.outcome === 'late' ? styles.outcomeLate : statement.outcome === 'partial' || open ? styles.outcomeOpen : styles.outcomeDone]}>
          {t(`score.outcome.${statement.outcome}`)}
        </Text>
      </View>
      <Text style={styles.statementTotal}>{formatPaise(statement.due)}</Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.kv}>
          <Text style={styles.kvLabel}>{label}</Text>
          <Text style={styles.kvValue}>{value}</Text>
        </View>
      ))}
      {hasOpenDue(statement) ? <StatementProgress statement={statement} /> : null}
    </View>
  );
}

/** One change: an icon by type, the sentence, the score after and the date, with a +3 / −10 pill. */
export function ScoreEventRow({ event, isLast }: { event: ScoreEvent; isLast?: boolean }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const colors = EVENT_COLORS[event.type];
  const text = scoreEventText(event);
  const delta = formatDelta(event.delta);
  const date = formatIstDayMonth(event.createdAt);
  const paidLine =
    (event.type === 'partial' || event.type === 'late') && event.due !== null && event.paid !== null
      ? t('score.paidOf', { due: formatPaise(event.due), paid: formatPaise(event.paid) })
      : null;
  const Icon =
    event.type === 'on_time' || event.type === 'good_cycle' ? CheckIcon : event.type === 'recovered' ? ArrowUpRightIcon : event.type === 'late' ? ArrowDownLeftIcon : ClockIcon;
  const deltaColor = event.delta > 0 ? styles.deltaUp : event.delta < 0 ? styles.deltaDown : styles.deltaFlat;
  return (
    <View
      accessibilityLabel={t('score.eventA11y', { date, delta, score: event.scoreAfter, text })}
      accessible
      style={[styles.row, !isLast && styles.divider]}
    >
      <View style={[styles.rowIcon, { backgroundColor: colors.soft }]}>
        <Icon color={colors.main} size={s(18)} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{text}</Text>
        {paidLine ? <Text style={styles.rowMeta}>{paidLine}</Text> : null}
        <Text style={styles.rowMeta}>{[t('score.eventScore', { score: event.scoreAfter }), date].join(' · ')}</Text>
      </View>
      <Text style={[styles.delta, deltaColor]}>{delta}</Text>
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: { backgroundColor: palette.background, flex: 1 },
    content: { flexGrow: 1, paddingBottom: s(24), paddingHorizontal: s(20) },
    hero: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(10),
      marginBottom: s(12),
      padding: s(18),
    },
    overdue: {
      alignSelf: 'stretch',
      backgroundColor: palette.dangerSoft,
      borderRadius: radius.card,
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      lineHeight: s.line(20),
      overflow: 'hidden',
      paddingHorizontal: s(12),
      paddingVertical: s(10),
      textAlign: 'center',
    },
    pay: { marginBottom: s(12) },
    sectionLabel: { paddingBottom: s(8), paddingTop: s(10) },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(8),
      marginBottom: s(8),
      padding: s(14),
    },
    cardNote: { color: palette.muted, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(21), marginBottom: s(8) },
    rule: { flexDirection: 'row', gap: s(10) },
    ruleDot: { backgroundColor: palette.gold, borderRadius: s(3), height: s(6), marginTop: s.line(8), width: s(6) },
    ruleText: { color: palette.text, flex: 1, ...fonts.regular, fontSize: s.font(14), lineHeight: s.line(21) },
    statementHead: { alignItems: 'center', flexDirection: 'row', gap: s(8) },
    statementTitle: { color: palette.text, flex: 1, ...fonts.bold, fontSize: s.font(15) },
    statementTotal: { color: palette.text, ...fonts.extraBold, fontSize: s.font(28) },
    outcome: {
      borderRadius: radius.pill,
      ...fonts.bold,
      fontSize: s.font(13),
      overflow: 'hidden',
      paddingHorizontal: s(9),
      paddingVertical: s(3),
    },
    outcomeDone: { backgroundColor: palette.accentSoft, color: palette.accent },
    outcomeOpen: { backgroundColor: palette.goldSoft, color: palette.onGold },
    outcomeLate: { backgroundColor: palette.dangerSoft, color: palette.danger },
    kv: { flexDirection: 'row', gap: s(8), justifyContent: 'space-between' },
    limitMax: { color: palette.muted, ...fonts.semiBold, fontSize: s.font(13) },
    limitNote: {
      backgroundColor: palette.goldSoft,
      borderRadius: radius.card,
      color: palette.onGold,
      ...fonts.semiBold,
      fontSize: s.font(13),
      lineHeight: s.line(19),
      overflow: 'hidden',
      paddingHorizontal: s(12),
      paddingVertical: s(8),
    },
    limitHistoryTitle: { marginTop: s(6) },
    limitReason: { flex: 1 },
    limitUp: { color: palette.accent },
    limitDown: { color: palette.danger },
    need: {
      alignItems: 'center',
      borderColor: palette.border,
      borderRadius: s(9),
      borderWidth: 1.5,
      height: s(18),
      justifyContent: 'center',
      marginTop: s.line(2),
      width: s(18),
    },
    needMet: { backgroundColor: palette.accentSoft, borderColor: palette.accent },
    needMetText: { color: palette.muted },
    kvLabel: { color: palette.muted, ...fonts.regular, fontSize: s.font(14) },
    kvValue: { color: palette.text, ...fonts.semiBold, fontSize: s.font(14) },
    row: { alignItems: 'center', flexDirection: 'row', gap: s(12), paddingVertical: s(12) },
    divider: { borderBottomColor: palette.border, borderBottomWidth: 1 },
    rowIcon: { alignItems: 'center', borderRadius: s(18), height: s(36), justifyContent: 'center', width: s(36) },
    rowCopy: { flex: 1, gap: s(2) },
    rowTitle: { color: palette.text, ...fonts.semiBold, fontSize: s.font(15), lineHeight: s.line(20) },
    rowMeta: { color: palette.muted, ...fonts.regular, fontSize: s.font(13), lineHeight: s.line(17) },
    delta: {
      borderRadius: radius.pill,
      ...fonts.bold,
      fontSize: s.font(13),
      overflow: 'hidden',
      paddingHorizontal: s(10),
      paddingVertical: s(4),
    },
    deltaUp: { backgroundColor: palette.accentSoft, color: palette.accent },
    deltaDown: { backgroundColor: palette.dangerSoft, color: palette.danger },
    deltaFlat: { backgroundColor: palette.track, color: palette.muted },
    empty: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      lineHeight: s.line(21),
      paddingVertical: s(24),
      textAlign: 'center',
    },
    inlineError: { color: palette.danger, ...fonts.semiBold, fontSize: s.font(14), marginBottom: s(12) },
    errorState: { gap: s(12), paddingTop: s(16) },
    skeletonGauge: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
    skeletonLabel: { marginBottom: s(8), marginTop: s(10) },
    skeletonGrow: { flex: 1 },
  });
}
