export type Script =
  | 'Latn'
  | 'Deva'
  | 'Gujr'
  | 'Beng'
  | 'Taml'
  | 'Telu'
  | 'Knda'
  | 'Mlym'
  | 'Guru'
  | 'Orya'
  | 'Arab'
  | 'Olck'
  | 'Mtei';

export type Language = {
  code: string;
  /** Name in its own script, shown large in the picker. */
  nativeName: string;
  englishName: string;
  /** BCP 47 locale for Intl (dates). Digits are always forced to Latin. */
  locale: string;
  script: Script;
  rtl: boolean;
  /** Tier 1: translated and shown. Tier 2: listed for later, never shown. */
  enabled: boolean;
};

export const LANGUAGES: Language[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', locale: 'en-IN', script: 'Latn', rtl: false, enabled: true },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', locale: 'hi-IN', script: 'Deva', rtl: false, enabled: true },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi', locale: 'mr-IN', script: 'Deva', rtl: false, enabled: true },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati', locale: 'gu-IN', script: 'Gujr', rtl: false, enabled: true },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', locale: 'bn-IN', script: 'Beng', rtl: false, enabled: true },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', locale: 'ta-IN', script: 'Taml', rtl: false, enabled: true },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', locale: 'te-IN', script: 'Telu', rtl: false, enabled: true },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', locale: 'kn-IN', script: 'Knda', rtl: false, enabled: true },
  { code: 'ml', nativeName: 'മലയാളം', englishName: 'Malayalam', locale: 'ml-IN', script: 'Mlym', rtl: false, enabled: true },
  { code: 'pa', nativeName: 'ਪੰਜਾਬੀ', englishName: 'Punjabi', locale: 'pa-IN', script: 'Guru', rtl: false, enabled: true },
  { code: 'or', nativeName: 'ଓଡ଼ିଆ', englishName: 'Odia', locale: 'or-IN', script: 'Orya', rtl: false, enabled: true },
  { code: 'as', nativeName: 'অসমীয়া', englishName: 'Assamese', locale: 'as-IN', script: 'Beng', rtl: false, enabled: true },

  // Tier 2: added later after review. No locale files yet; never shown in a picker.
  { code: 'ur', nativeName: 'اردو', englishName: 'Urdu', locale: 'ur-IN', script: 'Arab', rtl: true, enabled: false },
  { code: 'ne', nativeName: 'नेपाली', englishName: 'Nepali', locale: 'ne-IN', script: 'Deva', rtl: false, enabled: false },
  { code: 'kok', nativeName: 'कोंकणी', englishName: 'Konkani', locale: 'kok-IN', script: 'Deva', rtl: false, enabled: false },
  { code: 'mai', nativeName: 'मैथिली', englishName: 'Maithili', locale: 'mai-IN', script: 'Deva', rtl: false, enabled: false },
  { code: 'sa', nativeName: 'संस्कृतम्', englishName: 'Sanskrit', locale: 'sa-IN', script: 'Deva', rtl: false, enabled: false },
  { code: 'sd', nativeName: 'सिन्धी', englishName: 'Sindhi', locale: 'sd-IN', script: 'Deva', rtl: false, enabled: false },
  { code: 'sat', nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ', englishName: 'Santali', locale: 'sat-IN', script: 'Olck', rtl: false, enabled: false },
  { code: 'doi', nativeName: 'डोगरी', englishName: 'Dogri', locale: 'doi-IN', script: 'Deva', rtl: false, enabled: false },
  { code: 'ks', nativeName: 'کٲشُر', englishName: 'Kashmiri', locale: 'ks-IN', script: 'Arab', rtl: true, enabled: false },
  { code: 'brx', nativeName: 'बड़ो', englishName: 'Bodo', locale: 'brx-IN', script: 'Deva', rtl: false, enabled: false },
  { code: 'mni', nativeName: 'ꯃꯩꯇꯩꯂꯣꯟ', englishName: 'Manipuri', locale: 'mni-IN', script: 'Mtei', rtl: false, enabled: false },
];

export const ENABLED_LANGUAGES = LANGUAGES.filter((language) => language.enabled);
export type LanguageCode = (typeof ENABLED_LANGUAGES)[number]['code'];
export const DEFAULT_LANGUAGE = 'en';

export function findLanguage(code: string | null | undefined): Language | undefined {
  return ENABLED_LANGUAGES.find((language) => language.code === code);
}

export function isEnabledLanguage(code: string | null | undefined): boolean {
  return Boolean(findLanguage(code));
}

/** "hi-IN", "hi", "en_US" -> an enabled code, or English. */
export function matchDeviceLanguage(deviceLocale: string | null | undefined): string {
  if (!deviceLocale) return DEFAULT_LANGUAGE;
  const base = deviceLocale.replace('_', '-').split('-')[0].toLowerCase();
  return findLanguage(base)?.code ?? DEFAULT_LANGUAGE;
}

/** Scripts that need the system font and roomier lines (everything but Latin). */
export function usesSystemFont(code: string): boolean {
  return (findLanguage(code)?.script ?? 'Latn') !== 'Latn';
}
