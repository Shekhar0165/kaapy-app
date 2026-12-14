import { t } from '../i18n';

/** "850 m", "2.4 km", "12 km" (rounded so the list doesn't look falsely precise). */
export function formatDistance(metres: number): string {
  if (metres < 1000) return t('location.meters', { value: Math.max(10, Math.round(metres / 10) * 10) });
  const km = metres / 1000;
  return t('location.kilometers', { value: km < 10 ? km.toFixed(1).replace(/\.0$/, '') : String(Math.round(km)) });
}
