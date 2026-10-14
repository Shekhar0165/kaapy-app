// Must run before i18next: Hermes may not ship Intl.PluralRules (plural keys need it).
import 'intl-pluralrules';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import { DEFAULT_LANGUAGE, ENABLED_LANGUAGES } from './languages';
import { resources } from './resources';

/**
 * All translations are bundled, so the app works offline. English is the source
 * of truth; a key missing in another language falls back to English (and warns
 * in development only).
 */
const warned = new Set<string>();

/**
 * Development only: warns when the current language has no text of its own for
 * a key and English is shown instead (i18next itself only reports keys missing
 * everywhere). Never changes the text.
 */
const warnOnEnglishFallback = {
  name: 'warnOnEnglishFallback',
  type: 'postProcessor' as const,
  process(value: string, keys: string | string[]) {
    const language = i18next.language;
    if (!__DEV__ || !language || language === DEFAULT_LANGUAGE) return value;
    const key = Array.isArray(keys) ? keys[0] : keys;
    const own = (k: string) => i18next.getResource(language, 'translation', k) !== undefined;
    if (!own(key) && !own(`${key}_one`) && !own(`${key}_other`) && !warned.has(`${language}:${key}`)) {
      warned.add(`${language}:${key}`);
      console.warn(`[i18n] "${key}" has no ${language} text; showing English`);
    }
    return value;
  },
};

i18next.use(initReactI18next).use(warnOnEnglishFallback).init({
  compatibilityJSON: 'v4',
  // Resources are bundled: initialise synchronously so the first render is translated.
  initAsync: false,
  fallbackLng: DEFAULT_LANGUAGE,
  interpolation: { escapeValue: false },
  lng: DEFAULT_LANGUAGE,
  missingKeyHandler: (languages, _namespace, key) => {
    if (__DEV__) console.warn(`[i18n] missing "${key}" for ${languages.join(',')}`);
  },
  postProcess: __DEV__ ? ['warnOnEnglishFallback'] : false,
  react: { useSuspense: false },
  resources,
  returnNull: false,
  saveMissing: __DEV__,
  supportedLngs: ENABLED_LANGUAGES.map((language) => language.code),
});

export const i18n = i18next;

/** For code outside React (services, alerts). Screens use useTranslation(). */
export const t: typeof i18next.t = ((...args: Parameters<typeof i18next.t>) =>
  i18next.t(...args)) as typeof i18next.t;
