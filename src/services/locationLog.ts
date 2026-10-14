import { Platform } from 'react-native';

import NativeKaapyLoc from '../../specs/NativeKaapyLoc';

/**
 * Only these fields can be logged. There is deliberately no field for
 * coordinates, addresses or anything typed by the owner.
 */
export type LocationLogFields = {
  provider?: string;
  /** Metres; rounded before logging. */
  accuracyM?: number;
  elapsedMs?: number;
  code?: string;
  approximate?: boolean;
  outcome?: string;
};

/** Debug builds only: logcat tag "KaapyLoc" on Android. */
export function logLocation(step: string, fields: LocationLogFields = {}): void {
  if (!__DEV__ || Platform.OS !== 'android' || !NativeKaapyLoc) return;
  const parts = [step];
  if (fields.provider !== undefined) parts.push(`provider=${fields.provider}`);
  if (fields.accuracyM !== undefined) parts.push(`accuracy=${Math.round(fields.accuracyM)}m`);
  if (fields.elapsedMs !== undefined) parts.push(`elapsed=${Math.round(fields.elapsedMs)}ms`);
  if (fields.approximate !== undefined) parts.push(`approximate=${fields.approximate}`);
  if (fields.outcome !== undefined) parts.push(`outcome=${fields.outcome}`);
  if (fields.code !== undefined) parts.push(`code=${fields.code}`);
  try {
    NativeKaapyLoc.debug(parts.join(' '));
  } catch {
    // Logging must never break the location flow.
  }
}
