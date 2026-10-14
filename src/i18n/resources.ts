import as from './locales/as.json';
import bn from './locales/bn.json';
import en from './locales/en.json';
import gu from './locales/gu.json';
import hi from './locales/hi.json';
import kn from './locales/kn.json';
import ml from './locales/ml.json';
import mr from './locales/mr.json';
import or from './locales/or.json';
import pa from './locales/pa.json';
import ta from './locales/ta.json';
import te from './locales/te.json';

/** Bundled translations for the enabled (Tier 1) languages. English is the source. */
export const resources = {
  as: { translation: as },
  bn: { translation: bn },
  en: { translation: en },
  gu: { translation: gu },
  hi: { translation: hi },
  kn: { translation: kn },
  ml: { translation: ml },
  mr: { translation: mr },
  or: { translation: or },
  pa: { translation: pa },
  ta: { translation: ta },
  te: { translation: te },
} as const;
