import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { FadeIn, ScalePressable } from '../animations/motion';
import type { KaapyScore, ScoreBand, ScoreEvent, ScoreStatement } from '../customer/api';
import { t } from '../i18n';
import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { formatIstDayMonth } from '../utils/datetime';
import { formatPaise } from '../utils/money';
import { ChevronRightIcon } from './icons';

/** Each band's colour (the gauge) and its pill: green for the good bands, gold for fair, the danger red for poor. */
export const bandColors: Record<ScoreBand, { main: string; soft: string; onSoft: string }> = {
  excellent: { main: palette.accentDeep, onSoft: palette.accentDeep, soft: palette.accentSoft },
  good: { main: palette.accent, onSoft: palette.accent, soft: palette.accentSoft },
  fair: { main: palette.gold, onSoft: palette.onGold, soft: palette.goldSoft },
  poor: { main: palette.danger, onSoft: palette.danger, soft: palette.dangerSoft },
};

/** "2026-12" -> "December" (in the app language). */
export function periodMonth(period: string): string {
  const month = Number(period.split('-')[1]);
  return month >= 1 && month <= 12 ? t(`score.month.${month}`) : period;
}

/** The last day to pay: dueBy is the next 1st at 00:00 IST, so the day before it ("31 Dec"). */
export function statementLastDay(statement: ScoreStatement): string {
  return formatIstDayMonth(new Date(new Date(statement.dueBy).getTime() - 60 * 1000));
}

/** "+3", "−10" (a real minus sign), "0". */
export function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `−${Math.abs(delta)}`;
  return '0';
}

/** One history line: "Paid December statement in full", "December statement not paid (2 months late in a row)". */
export function scoreEventText(event: ScoreEvent): string {
  const month = event.period ? periodMonth(event.period) : '';
  switch (event.type) {
    case 'on_time':
      return t('score.event.on_time', { month });
    case 'partial':
      return t('score.event.partial', { month });
    case 'late':
      return t('score.event.late', { count: Math.max(1, event.lateMonths ?? 1), month });
    case 'good_cycle':
      return t('score.event.good_cycle');
    default:
      return t('score.event.recovered', { count: Math.max(1, event.lateMonths ?? 1) });
  }
}

/** The open statement still has something left to pay. */
export function hasOpenDue(statement: ScoreStatement | null): statement is ScoreStatement {
  return statement !== null && statement.outcome === 'open' && statement.due > 0;
}

/** A semicircle from 0 (left) to 100 (right), filled up to the score in the band colour. */
export function ScoreGauge({ score, max = 100, band, size }: { score: number; max?: number; band: ScoreBand; size: number }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const stroke = Math.max(8, Math.round(size * 0.09));
  const r = (size - stroke) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const height = size / 2 + stroke / 2;
  const share = Math.min(1, Math.max(0, score / max));
  const angle = Math.PI * (1 - share);
  const endX = cx + r * Math.cos(angle);
  const endY = cy - r * Math.sin(angle);
  const track = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  const fill = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${endX.toFixed(2)} ${endY.toFixed(2)}`;
  return (
    <View style={[styles.gauge, { height, width: size }]}>
      <Svg height={height} width={size}>
        <Path d={track} fill="none" stroke={palette.track} strokeLinecap="round" strokeWidth={stroke} />
        {share > 0 ? (
          <Path d={fill} fill="none" stroke={bandColors[band].main} strokeLinecap="round" strokeWidth={stroke} />
        ) : null}
      </Svg>
      <View style={styles.gaugeCenter}>
        <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.gaugeScore, { fontSize: s.font(size * 0.24) }]}>
          {score}
        </Text>
        <Text style={styles.gaugeMax}>{t('score.outOf', { max })}</Text>
      </View>
    </View>
  );
}

export function BandPill({ band }: { band: ScoreBand }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const colors = bandColors[band];
  return (
    <Text style={[styles.bandPill, { backgroundColor: colors.soft, color: colors.onSoft }]}>{t(`score.band.${band}`)}</Text>
  );
}

/** "This month: pay ₹150 by 31 Dec", with a bar of paid / due. */
export function StatementProgress({ statement }: { statement: ScoreStatement }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const share = statement.due > 0 ? Math.min(1, statement.paid / statement.due) : 1;
  const paidInFull = statement.paid >= statement.due;
  return (
    <View style={styles.progress}>
      <Text style={styles.progressTitle}>
        {paidInFull
          ? t('score.paidInFull')
          : t('score.thisMonth', { amount: formatPaise(statement.due), date: statementLastDay(statement) })}
      </Text>
      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${Math.round(share * 100)}%` }]} />
      </View>
      <Text style={styles.progressMeta}>
        {t('score.paidOf', { due: formatPaise(statement.due), paid: formatPaise(Math.min(statement.paid, statement.due)) })}
      </Text>
    </View>
  );
}

/** The overdue line: "Pay ₹200 to get 8 points back". */
export function overdueText(overdue: NonNullable<KaapyScore['overdue']>): string {
  const amount = formatPaise(overdue.remaining);
  return overdue.pointsBack > 0
    ? t('score.overdueLine', { amount, count: overdue.pointsBack })
    : t('score.overdueNoPoints', { amount });
}

/**
 * The customer's Kaapy score on Home: a small gauge, the band, what is overdue
 * (pay it to get points back) and this month's statement. Tapping opens the details.
 */
export function KaapyScoreCard({ score, onPress }: { score: KaapyScore; onPress?: () => void }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t: translate } = useTranslation();
  const band = translate(`score.band.${score.band}`);
  const overdue = score.overdue ? overdueText(score.overdue) : null;
  const open = hasOpenDue(score.current) ? score.current : null;
  return (
    <FadeIn distance={10} style={styles.wrap}>
      <ScalePressable
        accessibilityHint={translate('score.openHint')}
        accessibilityLabel={[translate('score.a11y', { band, max: score.max, score: score.score }), overdue]
          .filter(Boolean)
          .join('. ')}
        accessibilityRole="button"
        disabled={!onPress}
        onPress={onPress}
        scaleTo={0.98}
        style={styles.card}
      >
        <View style={styles.top}>
          <ScoreGauge band={score.band} max={score.max} score={score.score} size={s(110)} />
          <View style={styles.topCopy}>
            <Text style={styles.title}>{translate('score.title')}</Text>
            <BandPill band={score.band} />
          </View>
          {onPress ? <ChevronRightIcon color={palette.muted} size={s(18)} /> : null}
        </View>
        {overdue ? <Text style={styles.overdue}>{overdue}</Text> : null}
        {open ? <StatementProgress statement={open} /> : null}
      </ScalePressable>
    </FadeIn>
  );
}

/**
 * The Kaapy score on Home as one row: "Kaapy score 75 · Good  ›" (a dot in the band
 * colour), plus the overdue line when there is one. Tapping opens the score screen,
 * which has the full gauge.
 */
export function KaapyScoreRow({ score, onPress }: { score: KaapyScore; onPress: () => void }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t: translate } = useTranslation();
  const band = translate(`score.band.${score.band}`);
  const overdue = score.overdue ? overdueText(score.overdue) : null;
  return (
    <ScalePressable
      accessibilityHint={translate('score.openHint')}
      accessibilityLabel={[translate('score.a11y', { band, max: score.max, score: score.score }), overdue]
        .filter(Boolean)
        .join('. ')}
      accessibilityRole="button"
      onPress={onPress}
      scaleTo={0.98}
      style={styles.row}
    >
      <View style={styles.rowTop}>
        <View style={[styles.rowDot, { backgroundColor: bandColors[score.band].main }]} />
        <Text style={styles.rowText}>{translate('score.row', { band, score: score.score })}</Text>
        <ChevronRightIcon color={palette.muted} size={s(18)} />
      </View>
      {overdue ? <Text style={styles.rowOverdue}>{overdue}</Text> : null}
    </ScalePressable>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    wrap: { marginBottom: s(12) },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(10),
      padding: s(14),
    },
    top: { alignItems: 'center', flexDirection: 'row', gap: s(14) },
    topCopy: { flex: 1, gap: s(6) },
    title: { color: palette.text, ...fonts.bold, fontSize: s.font(17) },
    gauge: { alignItems: 'center', justifyContent: 'flex-end' },
    gaugeCenter: { alignItems: 'center', bottom: 0, left: 0, position: 'absolute', right: 0 },
    gaugeScore: { color: palette.text, ...fonts.extraBold },
    gaugeMax: { color: palette.muted, ...fonts.medium, fontSize: s.font(13) },
    bandPill: {
      alignSelf: 'flex-start',
      borderRadius: radius.pill,
      ...fonts.bold,
      fontSize: s.font(13),
      overflow: 'hidden',
      paddingHorizontal: s(10),
      paddingVertical: s(4),
    },
    overdue: {
      backgroundColor: palette.dangerSoft,
      borderRadius: radius.card,
      color: palette.danger,
      ...fonts.semiBold,
      fontSize: s.font(14),
      lineHeight: s.line(20),
      overflow: 'hidden',
      paddingHorizontal: s(12),
      paddingVertical: s(10),
    },
    progress: { gap: s(6) },
    progressTitle: { color: palette.text, ...fonts.semiBold, fontSize: s.font(14), lineHeight: s.line(20) },
    progressMeta: { color: palette.muted, ...fonts.regular, fontSize: s.font(13) },
    track: { backgroundColor: palette.track, borderRadius: s(4), height: s(8), overflow: 'hidden' },
    row: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.card,
      borderWidth: 1,
      gap: s(4),
      justifyContent: 'center',
      marginBottom: s(12),
      minHeight: s(48),
      paddingHorizontal: s(14),
      paddingVertical: s(10),
    },
    rowTop: { alignItems: 'center', flexDirection: 'row', gap: s(10) },
    rowDot: { borderRadius: s(5), height: s(10), width: s(10) },
    rowText: { color: palette.text, flex: 1, ...fonts.semiBold, fontSize: s.font(15), lineHeight: s.line(21) },
    rowOverdue: { color: palette.danger, ...fonts.semiBold, fontSize: s.font(13), lineHeight: s.line(19) },
    trackFill: { backgroundColor: palette.accent, borderRadius: s(4), height: '100%' },
  });
}
