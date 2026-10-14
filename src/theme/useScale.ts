import { useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';

import { usesSystemFont } from '../i18n/languages';
import { textSizeFactor, useTextSize } from './textSize';

const BASE_WIDTH = 390;
/** Indic letters stack vowel signs above and below: give lines more room. */
const INDIC_LINE_FACTOR = 1.15;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/**
 * s(n): a layout size scaled to the screen width.
 * s.font(n): a font size, also scaled by the owner's text size (Settings).
 * s.line(n): a line height, like s.font plus extra room for Indic scripts.
 */
export type Scale = ((value: number) => number) & {
  font: (value: number) => number;
  line: (value: number) => number;
};

export function useScale() {
  const { width, height } = useWindowDimensions();
  // Re-render on language and text size changes so styles are rebuilt.
  const { i18n } = useTranslation();
  const textSize = useTextSize();
  const scale = clamp(width / BASE_WIDTH, 0.9, 1.2);
  const textScale = textSizeFactor(textSize);
  const lineExtra = usesSystemFont(i18n.language) ? INDIC_LINE_FACTOR : 1;
  const isCompactHeight = height < 700;

  const s = ((value: number) => Math.round(value * scale)) as Scale;
  s.font = (value: number) => Math.round(value * scale * textScale);
  s.line = (value: number) => Math.round(value * scale * textScale * lineExtra);
  return { s, scale, textScale, isCompactHeight };
}
