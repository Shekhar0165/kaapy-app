import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export type TextSize = 'normal' | 'large' | 'xlarge';

export const TEXT_SIZES: { value: TextSize; factor: number }[] = [
  { factor: 1, value: 'normal' },
  { factor: 1.15, value: 'large' },
  { factor: 1.3, value: 'xlarge' },
];

const STORAGE_KEY = '@kaapy/text-size';
let current: TextSize = 'normal';
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function textSizeFactor(size: TextSize = current): number {
  return TEXT_SIZES.find((item) => item.value === size)?.factor ?? 1;
}

/** Loads the saved text size (kept on this phone only). */
export async function initTextSize(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (saved === 'normal' || saved === 'large' || saved === 'xlarge') {
      current = saved;
      emit();
    }
  } catch {
    // Normal size.
  }
}

export async function setTextSize(size: TextSize): Promise<void> {
  current = size;
  emit();
  await AsyncStorage.setItem(STORAGE_KEY, size).catch(() => undefined);
}

export function useTextSize(): TextSize {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

/** Test hook. */
export function resetTextSizeForTests(): void {
  current = 'normal';
  emit();
}
