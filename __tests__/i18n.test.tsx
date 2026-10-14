import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import { i18n, t } from '../src/i18n';
import { ENABLED_LANGUAGES, LANGUAGES, matchDeviceLanguage } from '../src/i18n/languages';
import { applyLanguage } from '../src/i18n/useLanguage';
import { WelcomeScreen } from '../src/screens/WelcomeScreen';
import { fontFor } from '../src/theme/theme';
import { formatIstDateTime, formatIstTime, istDayLabel, resetDateFormatCacheForTests } from '../src/utils/datetime';
import { firstGrapheme, firstGraphemeFallback, initialOf } from '../src/utils/grapheme';
import { formatPaise } from '../src/utils/money';
import { makeNavigation, render } from '../test-utils/render';

const { checkLocale, runCheck } = require('../scripts/i18n-check');

jest.setTimeout(30000);

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});

describe('locale files', () => {
  test('every enabled locale has exactly the English keys, no empty values, same placeholders', () => {
    const report: Record<string, string[]> = runCheck();
    for (const language of ENABLED_LANGUAGES) {
      expect({ language: language.code, problems: report[language.code] }).toEqual({
        language: language.code,
        problems: [],
      });
    }
  });

  test('the check catches missing, extra, empty and changed placeholders', () => {
    const english = { a: 'Hi {{name}}', b: 'Two', c_one: '{{count}} entry', c_other: '{{count}} entries' };
    expect(checkLocale(english, { a: 'नमस्ते {{name}}', b: 'दो', c_one: '{{count}}', c_other: '{{count}}' }, 'hi-IN')).toEqual([]);
    expect(checkLocale(english, { a: 'नमस्ते {{naam}}', c_other: '{{count}}', d: 'x' }, 'hi-IN')).toEqual(
      expect.arrayContaining([
        'missing key b',
        'extra key d',
        'missing plural form c_one',
        expect.stringContaining('placeholders differ in a'),
      ]),
    );
    expect(checkLocale(english, { a: 'नमस्ते {{name}}', b: ' ', c_one: 'x', c_other: '{{count}}' }, 'hi-IN')).toEqual(
      expect.arrayContaining(['empty value b', expect.stringContaining('placeholders differ in c_one')]),
    );
  });
});

describe('languages', () => {
  test('12 enabled (Tier 1) and Tier 2 listed but disabled', () => {
    expect(ENABLED_LANGUAGES.map((language) => language.code)).toEqual([
      'en', 'hi', 'mr', 'gu', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'or', 'as',
    ]);
    const tier2 = LANGUAGES.filter((language) => !language.enabled).map((language) => language.code);
    expect(tier2).toEqual(['ur', 'ne', 'kok', 'mai', 'sa', 'sd', 'sat', 'doi', 'ks', 'brx', 'mni']);
    expect(LANGUAGES.find((language) => language.code === 'ur')?.rtl).toBe(true);
    expect(ENABLED_LANGUAGES.every((language) => !language.rtl)).toBe(true);
  });

  test.each([
    ['hi-IN', 'hi'],
    ['ta_IN', 'ta'],
    ['mr', 'mr'],
    ['en-US', 'en'],
    ['ur-IN', 'en'],
    ['fr-FR', 'en'],
    [null, 'en'],
  ])('phone language %s preselects %s', (locale, code) => {
    expect(matchDeviceLanguage(locale)).toBe(code);
  });

  test('a key missing in a language falls back to English and warns in development', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    i18n.addResource('en', 'translation', 'testOnly.english', 'Only in English');
    await i18n.changeLanguage('ta');
    expect(t('testOnly.english')).toBe('Only in English');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('testOnly.english'));
    warn.mockRestore();
  });

  test('plural keys pick the right form', async () => {
    expect(t('balance.customersWithDues', { count: 1 })).toBe('1 customer has dues');
    expect(t('balance.customersWithDues', { count: 5 })).toBe('5 customers have dues');
    await i18n.changeLanguage('hi');
    expect(t('balance.customersWithDues', { count: 5 })).toContain('5');
  });

  test('changing the language updates a mounted screen at once', async () => {
    const screen = await render(<WelcomeScreen navigation={makeNavigation()} route={{} as any} />, { withShop: false });
    expect(screen.text()).toContain("Your shop's khata, always up to date.");
    await ReactTestRenderer.act(async () => {
      await applyLanguage('hi');
    });
    expect(screen.text()).toContain(i18n.getResource('hi', 'translation', 'welcome.title'));
    expect(screen.text()).not.toContain("Your shop's khata");
    // The language chip shows the native name.
    expect(screen.text()).toContain('हिन्दी');
  });
});

describe('numbers and dates', () => {
  const at = '2026-10-14T06:13:00.000Z'; // 11:43 AM in India

  test('money keeps Indian grouping and Latin digits in every language', async () => {
    for (const language of ENABLED_LANGUAGES) {
      await i18n.changeLanguage(language.code);
      expect(formatPaise(12000000)).toBe('₹1,20,000');
    }
  });

  test.each(ENABLED_LANGUAGES.map((language) => [language.code]))('%s dates use Latin digits and IST', (code) => {
    resetDateFormatCacheForTests();
    const text = formatIstDateTime(at, code);
    expect(text).toMatch(/14/);
    expect(text).toMatch(/11[:.]43/);
    expect(text).not.toMatch(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/);
  });

  test('English keeps the fixed format', () => {
    expect(formatIstDateTime(at, 'en')).toBe('14 Oct 2026, 11:43 AM');
    expect(formatIstTime(at, 'en')).toBe('11:43 AM');
  });

  test('without usable Intl the month names come from the locale file', async () => {
    resetDateFormatCacheForTests();
    const original = Intl.DateTimeFormat;
    (Intl as { DateTimeFormat: unknown }).DateTimeFormat = Object.assign(
      () => {
        throw new Error('no ICU data');
      },
      { supportedLocalesOf: () => [] },
    );
    try {
      await i18n.changeLanguage('hi');
      const month = i18n.getResource('hi', 'translation', 'dates.monthShort.10');
      expect(formatIstDateTime(at, 'hi')).toContain(month);
      expect(formatIstDateTime(at, 'hi')).toContain('11:43');
    } finally {
      (Intl as { DateTimeFormat: unknown }).DateTimeFormat = original;
      resetDateFormatCacheForTests();
    }
  });

  test('Today and Yesterday are translated', async () => {
    const now = new Date('2026-10-14T10:00:00.000Z');
    expect(istDayLabel('2026-10-14', now)).toBe('Today');
    expect(istDayLabel('2026-10-13', now)).toBe('Yesterday');
    await i18n.changeLanguage('ta');
    expect(istDayLabel('2026-10-14', now)).toBe(i18n.getResource('ta', 'translation', 'dates.today'));
  });
});

describe('avatar initial (first grapheme)', () => {
  // Expected values from ICU's grapheme rules (Node's Intl.Segmenter).
  const cases: [string, string][] = [
    ['क्षितिज शर्मा', 'क्षि'],
    ['श्रीराम', 'श्री'],
    ['ஸ்ரீனிவாசன்', 'ஸ்'],
    ['கணேஷ்', 'க'],
    ['শ্রীকান্ত', 'শ্রী'],
    ['স্বপন', 'স্ব'],
    ['ਗੁਰਪ੍ਰੀਤ', 'ਗੁ'],
    ['ಕೃಷ್ಣ', 'ಕೃ'],
    ['കൃഷ്ണൻ', 'കൃ'],
    ['త్రివేణి', 'త్రి'],
    ['ଜ୍ୟୋତି', 'ଜ୍ୟୋ'],
    ['émile', 'é'],
    ['Ramesh', 'R'],
  ];

  test.each(cases)('fallback (no Intl.Segmenter): %s -> %s', (name, expected) => {
    expect(firstGraphemeFallback(name)).toBe(expected);
  });

  test.each(cases)('with Intl.Segmenter: %s -> %s', (name, expected) => {
    expect(firstGrapheme(name)).toBe(expected);
  });

  test('initialOf trims, upper-cases Latin and never splits Indic letters', () => {
    expect(initialOf('  ramesh')).toBe('R');
    expect(initialOf('क्षितिज')).toBe('क्षि');
    expect(initialOf('')).toBe('');
  });
});

describe('fonts', () => {
  test('Figtree for English; the system font with weights 400/500/700 for Indic scripts', () => {
    expect(fontFor('en', 'bold')).toEqual({ fontFamily: 'Figtree-Bold' });
    expect(fontFor('hi', 'regular')).toEqual({ fontWeight: '400' });
    expect(fontFor('ta', 'medium')).toEqual({ fontWeight: '500' });
    expect(fontFor('ml', 'extraBold')).toEqual({ fontWeight: '700' });
    expect(fontFor('bn', 'semiBold')).toEqual({ fontWeight: '700' });
  });
});
