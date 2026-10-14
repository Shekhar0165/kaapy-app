import type { TextStyle } from 'react-native';

import { i18n } from '../i18n';
import { usesSystemFont } from '../i18n/languages';

export const palette = {
  background: '#FBF7F3',
  surface: '#FFFFFF',
  text: '#231A15',
  muted: '#6B5E55',
  border: '#E9DFD6',
  placeholder: '#8A7C72',
  // Money the customer owes you
  accent: '#B84A24',
  accentSoft: '#F8E7DF',
  accentDeep: '#5C2410',
  // Money received
  teal: '#0E6A73',
  tealSoft: '#DDEFF0',
  tealDark: '#0A3F44',
  smsText: '#1B2A2C',
  track: '#EFE6DD',
  onAccent: '#FFFFFF',
} as const;

export type FontWeightName = 'regular' | 'medium' | 'semiBold' | 'bold' | 'extraBold';

const FIGTREE: Record<FontWeightName, string> = {
  regular: 'Figtree-Regular',
  medium: 'Figtree-Medium',
  semiBold: 'Figtree-SemiBold',
  bold: 'Figtree-Bold',
  extraBold: 'Figtree-ExtraBold',
};

// Indic scripts use the phone's own fonts (Figtree has no Indic letters) with
// only the weights those fonts reliably have: 400, 500 and 700.
const SYSTEM_WEIGHTS: Record<FontWeightName, '400' | '500' | '700'> = {
  regular: '400',
  medium: '500',
  semiBold: '700',
  bold: '700',
  extraBold: '700',
};

/** Font style for a language and weight: Figtree for English, the system font otherwise. */
export function fontFor(language: string, weight: FontWeightName): TextStyle {
  return usesSystemFont(language) ? { fontWeight: SYSTEM_WEIGHTS[weight] } : { fontFamily: FIGTREE[weight] };
}

/**
 * Font styles for the current app language. Spread them into a style
 * (`...fonts.bold`). Read at render time, so styles built in a component pick
 * up a language change on the next render (useScale re-renders on it).
 */
export const fonts = {
  get regular() {
    return fontFor(i18n.language, 'regular');
  },
  get medium() {
    return fontFor(i18n.language, 'medium');
  },
  get semiBold() {
    return fontFor(i18n.language, 'semiBold');
  },
  get bold() {
    return fontFor(i18n.language, 'bold');
  },
  get extraBold() {
    return fontFor(i18n.language, 'extraBold');
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 12,
  input: 14,
  button: 16,
  card: 20,
  hero: 22,
} as const;

export const sizes = {
  buttonHeight: 56,
  inputHeight: 54,
  tabBarHeight: 76,
  backButton: 44,
} as const;

export type EntryType = 'gave' | 'got';

// "You gave" is money the customer owes (accent); "You got" is money received (teal).
export const entryColors: Record<EntryType, { main: string; soft: string }> = {
  gave: { main: palette.accent, soft: palette.accentSoft },
  got: { main: palette.teal, soft: palette.tealSoft },
};
