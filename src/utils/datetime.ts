// The one place that turns stored times into words. Ledger times are stored in
// UTC by the server and always shown in India time (Asia/Kolkata, UTC+5:30, no
// daylight saving), whatever the phone's own time zone, and always with Latin
// digits (0-9) in every language.
//
// English uses a fixed format. Other languages use Intl with "-u-nu-latn" and
// the Asia/Kolkata zone. Some phones' Intl data lacks a language (or the
// engine has no Intl at all); then the month names come from the locale files
// and the parts are put together here.

import { i18n } from '../i18n';
import { findLanguage } from '../i18n/languages';

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const NON_LATIN_DIGIT = /[٠-٩۰-۹०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/;

type IstParts = { year: number; month: number; day: number; hours: number; minutes: number };
type Style = 'dateTime' | 'date' | 'dayMonth' | 'time';

const INTL_OPTIONS: Record<Style, Intl.DateTimeFormatOptions> = {
  date: { day: 'numeric', month: 'short', year: 'numeric' },
  dateTime: { day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short', year: 'numeric' },
  dayMonth: { day: 'numeric', month: 'short' },
  time: { hour: 'numeric', minute: '2-digit' },
};

function toIst(value: Date | string): IstParts {
  const shifted = new Date(new Date(value).getTime() + IST_OFFSET_MS);
  return {
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    month: shifted.getUTCMonth(),
    year: shifted.getUTCFullYear(),
  };
}

/** Month and AM/PM words from the locale file (English when missing). */
function manualFormat(parts: IstParts, style: Style, language: string): string {
  const tr = (key: string) => i18n.t(key, { lng: language });
  const month = tr(`dates.monthShort.${parts.month + 1}`);
  const hour12 = parts.hours % 12 === 0 ? 12 : parts.hours % 12;
  const time = `${hour12}:${String(parts.minutes).padStart(2, '0')} ${tr(parts.hours < 12 ? 'dates.am' : 'dates.pm')}`;
  switch (style) {
    case 'time':
      return time;
    case 'dayMonth':
      return `${parts.day} ${month}`;
    case 'date':
      return `${parts.day} ${month} ${parts.year}`;
    default:
      return `${parts.day} ${month} ${parts.year}, ${time}`;
  }
}

const intlWorks = new Map<string, boolean>();

/**
 * Whether this phone's Intl can format the locale properly: it knows the
 * locale, honours the time zone, gives Latin digits, and has real month names
 * (not the English fallback).
 */
function canUseIntl(locale: string): boolean {
  const cached = intlWorks.get(locale);
  if (cached !== undefined) return cached;
  let works = false;
  try {
    const supported = Intl.DateTimeFormat.supportedLocalesOf([locale]).length > 0;
    const sample = new Intl.DateTimeFormat(`${locale}-u-nu-latn`, {
      day: 'numeric',
      month: 'long',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(Date.UTC(2026, 0, 15, 6)));
    works = supported && !NON_LATIN_DIGIT.test(sample) && !/January/.test(sample) && /15/.test(sample);
  } catch {
    works = false;
  }
  intlWorks.set(locale, works);
  return works;
}

function format(value: Date | string, style: Style, language = i18n.language): string {
  const parts = toIst(value);
  const locale = findLanguage(language)?.locale;
  if (!locale || language === 'en' || !canUseIntl(locale)) return manualFormat(parts, style, language);
  try {
    const text = new Intl.DateTimeFormat(`${locale}-u-nu-latn`, {
      ...INTL_OPTIONS[style],
      timeZone: 'Asia/Kolkata',
    }).format(new Date(value));
    return NON_LATIN_DIGIT.test(text) ? manualFormat(parts, style, language) : text;
  } catch {
    return manualFormat(parts, style, language);
  }
}

/** "14 Oct 2026, 11:43 AM" in IST. */
export function formatIstDateTime(value: Date | string, language?: string): string {
  return format(value, 'dateTime', language);
}

/** "11:43 AM" in IST. */
export function formatIstTime(value: Date | string, language?: string): string {
  return format(value, 'time', language);
}

/** "14 Oct" in IST. */
export function formatIstDayMonth(value: Date | string, language?: string): string {
  return format(value, 'dayMonth', language);
}

/** "2026-10-14": the IST calendar day, for grouping. */
export function istDayKey(value: Date | string): string {
  const { year, month, day } = toIst(value);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function dayKeyToDate(dayKey: string): Date {
  const [year, month, day] = dayKey.split('-').map(Number);
  // Noon IST on that day, so formatting in IST lands on the same date.
  return new Date(Date.UTC(year, month - 1, day, 6, 30));
}

/** "Today", "Yesterday", or "12 Oct 2026" for an IST day key. */
export function istDayLabel(dayKey: string, now: Date = new Date()): string {
  const today = istDayKey(now);
  const yesterday = istDayKey(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  if (dayKey === today) return i18n.t('dates.today');
  if (dayKey === yesterday) return i18n.t('dates.yesterday');
  return format(dayKeyToDate(dayKey), 'date');
}

/** "Today", "Yesterday", or "10 Oct" (IST). */
export function relativeDayShort(value: Date | string, now: Date = new Date()): string {
  const key = istDayKey(value);
  if (key === istDayKey(now)) return i18n.t('dates.today');
  if (key === istDayKey(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return i18n.t('dates.yesterday');
  return formatIstDayMonth(value);
}

/** Test hook. */
export function resetDateFormatCacheForTests(): void {
  intlWorks.clear();
}
