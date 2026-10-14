import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback } from 'react';
import { NativeModules } from 'react-native';
import { useTranslation } from 'react-i18next';

import { i18n } from './index';
import {
  DEFAULT_LANGUAGE,
  ENABLED_LANGUAGES,
  findLanguage,
  matchDeviceLanguage,
  type Language,
} from './languages';

const LANGUAGE_KEY = '@kaapy/language';
const LANGUAGE_CHOSEN_KEY = '@kaapy/languageChosen';

/** The phone's language, e.g. "hi-IN" (best effort). */
export function deviceLocale(): string | null {
  try {
    const fromNative: unknown =
      NativeModules.I18nManager?.localeIdentifier ??
      NativeModules.SettingsManager?.settings?.AppleLocale ??
      NativeModules.SettingsManager?.settings?.AppleLanguages?.[0];
    if (typeof fromNative === 'string' && fromNative) return fromNative;
  } catch {
    // Fall through to Intl.
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale ?? null;
  } catch {
    return null;
  }
}

/** The enabled language that best matches the phone, or English. */
export function detectDeviceLanguage(): string {
  return matchDeviceLanguage(deviceLocale());
}

/**
 * Called once at start-up: uses the saved language, or the phone's language.
 * Returns whether the owner has ever picked a language themselves.
 */
export async function initLanguage(): Promise<{ chosen: boolean }> {
  let saved: string | null = null;
  let chosen = false;
  try {
    [saved, chosen] = await Promise.all([
      AsyncStorage.getItem(LANGUAGE_KEY),
      AsyncStorage.getItem(LANGUAGE_CHOSEN_KEY).then((value) => value === 'yes'),
    ]);
  } catch {
    // Storage unavailable: phone language, and nothing chosen.
  }
  const code = findLanguage(saved)?.code ?? detectDeviceLanguage();
  if (i18n.language !== code) await i18n.changeLanguage(code);
  return { chosen };
}

/** Switches every mounted screen at once (no restart) and remembers the choice. */
export async function applyLanguage(code: string, { chosen = true } = {}): Promise<void> {
  const language = findLanguage(code)?.code ?? DEFAULT_LANGUAGE;
  await i18n.changeLanguage(language);
  try {
    await AsyncStorage.setItem(LANGUAGE_KEY, language);
    if (chosen) await AsyncStorage.setItem(LANGUAGE_CHOSEN_KEY, 'yes');
  } catch {
    // The language still applies for this session.
  }
}

export async function isLanguageChosen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(LANGUAGE_CHOSEN_KEY)) === 'yes';
  } catch {
    return false;
  }
}

/** Current language and a setter. Re-renders when the language changes. */
export function useLanguage(): {
  language: Language;
  code: string;
  languages: Language[];
  setLanguage: (code: string) => Promise<void>;
} {
  const { i18n: instance } = useTranslation();
  const language = findLanguage(instance.language) ?? findLanguage(DEFAULT_LANGUAGE)!;
  const setLanguage = useCallback((code: string) => applyLanguage(code), []);
  return { code: language.code, language, languages: ENABLED_LANGUAGES, setLanguage };
}
