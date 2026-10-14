// The first "letter as people see it" of a name, for avatars. A letter in an
// Indic script is often several code points (consonant + vowel sign, or a
// conjunct like क्ष), so taking the first code point would split it.

/** Brahmic blocks: start of each 128-code-point block. */
const INDIC_BLOCKS = [0x0900, 0x0980, 0x0a00, 0x0a80, 0x0b00, 0x0b80, 0x0c00, 0x0c80, 0x0d00];
/** Scripts whose virama joins the next consonant into one visible conjunct (Unicode 15.1 rule). */
const CONJUNCT_BLOCKS = new Set([0x0900, 0x0980, 0x0a80, 0x0b00, 0x0c00, 0x0d00]);
const VIRAMA_OFFSET = 0x4d;

function indicBlock(code: number): number | null {
  for (const start of INDIC_BLOCKS) {
    if (code >= start && code < start + 0x80) return start;
  }
  return null;
}

/** Vowel signs, virama, nukta, anusvara/visarga and other marks inside a Brahmic block. */
function isIndicMark(code: number): boolean {
  const block = indicBlock(code);
  if (block === null) return false;
  const offset = code - block;
  return (
    offset <= 0x03 ||
    (offset >= 0x3a && offset <= 0x4f && offset !== 0x3d) ||
    (offset >= 0x51 && offset <= 0x57) ||
    offset === 0x62 ||
    offset === 0x63 ||
    (block === 0x0d00 && offset === 0x81)
  );
}

function isIndicLetter(code: number): boolean {
  const block = indicBlock(code);
  if (block === null) return false;
  const offset = code - block;
  // Main letters, plus the extra letters at the end of a block: nukta forms
  // (क़, ড়, ୟ ...), vocalic RR/LL, and Assamese/Odia additions (ৰ, ৱ, ୱ).
  // Digits (0x66-0x6F) are not letters.
  return (offset >= 0x05 && offset <= 0x39) || (offset >= 0x58 && offset <= 0x61) || (offset >= 0x70 && offset <= 0x7f);
}

/** True for a base letter (consonant or vowel) of a Brahmic script. */
export function isIndicLetterChar(char: string): boolean {
  return isIndicLetter(char.codePointAt(0) ?? 0);
}

function isCombining(code: number): boolean {
  return (
    (code >= 0x0300 && code <= 0x036f) || // combining diacritics
    (code >= 0x1ab0 && code <= 0x1aff) ||
    (code >= 0x1dc0 && code <= 0x1dff) ||
    (code >= 0xfe00 && code <= 0xfe0f) || // variation selectors
    code === 0x200c || // ZWNJ
    code === 0x200d || // ZWJ
    isIndicMark(code)
  );
}

/** Hand-written fallback for engines without Intl.Segmenter (Hermes). */
export function firstGraphemeFallback(text: string): string {
  const chars = Array.from(text);
  if (chars.length === 0) return '';
  let result = chars[0];
  for (let index = 1; index < chars.length; index += 1) {
    const code = chars[index].codePointAt(0)!;
    const previous = chars[index - 1].codePointAt(0)!;
    const previousBlock = indicBlock(previous);
    const joinsConjunct =
      previousBlock !== null &&
      CONJUNCT_BLOCKS.has(previousBlock) &&
      previous - previousBlock === VIRAMA_OFFSET &&
      isIndicLetter(code) &&
      indicBlock(code) === previousBlock;
    if (isCombining(code) || joinsConjunct) {
      result += chars[index];
    } else {
      break;
    }
  }
  return result;
}

type SegmenterLike = new (
  locale?: string,
  options?: { granularity: 'grapheme' },
) => { segment(text: string): Iterable<{ segment: string }> };

/** First grapheme of the trimmed text ("" for empty). Uses Intl.Segmenter when available. */
export function firstGrapheme(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const Segmenter = (Intl as unknown as { Segmenter?: SegmenterLike }).Segmenter;
  if (typeof Segmenter === 'function') {
    try {
      for (const { segment } of new Segmenter(undefined, { granularity: 'grapheme' }).segment(trimmed)) {
        return segment;
      }
    } catch {
      // Fall back below.
    }
  }
  return firstGraphemeFallback(trimmed);
}

/** Avatar initial: the first grapheme, upper-cased for Latin letters. */
export function initialOf(name: string): string {
  return firstGrapheme(name).toLocaleUpperCase();
}
