import type { TextStyle } from 'react-native';

import { i18n } from '../i18n';
import { usesSystemFont } from '../i18n/languages';

// Green and gold (Kaapy design board): green is the brand and money received,
// gold the highlight, and the warm red-orange only for amounts owed (digits).
export const palette = {
  background: '#FAF8F2',
  surface: '#FFFFFF',
  text: '#1B2A22',
  muted: '#5C6861',
  border: '#E6E3D2',
  placeholder: '#727D76',
  // Brand: buttons, tabs, links, focus, selections
  accent: '#0B6B4D',
  accentSoft: '#DFF0E8',
  accentDeep: '#084D38',
  // Money received / settled (same green as the brand)
  teal: '#0B6B4D',
  tealSoft: '#DFF0E8',
  tealDark: '#084D38',
  // Money the customer owes and "You gave": orange, so it never looks like
  // the green of "You got" (and stays apart from the red of errors).
  due: '#D35F00',
  dueSoft: '#FDECD9',
  dueDeep: '#94430A',
  // Errors and destructive actions: a true red, so they never look like an amount owed.
  danger: '#B42318',
  dangerSoft: '#FDE8E6',
  // Highlight
  gold: '#E0A030',
  goldSoft: '#FBF0D9',
  onGold: '#2B1F00',
  messageText: '#1B2A22',
  track: '#ECE9DE',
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
  input: 12,
  button: 14,
  card: 16,
  hero: 20,
  pill: 999,
} as const;

export const sizes = {
  buttonHeight: 54,
  inputHeight: 58,
  tabBarHeight: 72,
  backButton: 34,
} as const;

export type EntryType = 'gave' | 'got';
/**
 * Any ledger entry: what a shop saves, plus the server-made ones: Kaapy credit
 * interest, "Paid by Kaapy" (a cash-out), "Paid online" (the customer paid
 * through Kaapy) and "Paid from Kaapy wallet" (the customer's prepaid money).
 */
export type LedgerEntryType = EntryType | 'interest' | 'kaapy_paid' | 'paid_online' | 'wallet_paid' | 'to_wallet';

// "You gave" is money the customer owes (due); "You got" is money received (teal).
// Interest adds to what's owed (due); Kaapy paying the khata off, an online payment
// and a wallet payment are money received (teal).
export const entryColors: Record<LedgerEntryType, { main: string; soft: string }> = {
  gave: { main: palette.due, soft: palette.dueSoft },
  got: { main: palette.teal, soft: palette.tealSoft },
  interest: { main: palette.due, soft: palette.dueSoft },
  kaapy_paid: { main: palette.teal, soft: palette.tealSoft },
  paid_online: { main: palette.teal, soft: palette.tealSoft },
  wallet_paid: { main: palette.teal, soft: palette.tealSoft },
  // Extra cash moved from this khata into the customer's Kaapy wallet (no advance kept here).
  to_wallet: { main: palette.onGold, soft: palette.goldSoft },
};

/** True when the entry raised the khata's balance (gave, interest; to_wallet takes the advance back to 0). */
export function raisesBalance(type: LedgerEntryType): boolean {
  return type === 'gave' || type === 'interest' || type === 'to_wallet';
}
