import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import NativeKaapySms, { type ActiveSim, type SimInventory } from '../../specs/NativeKaapySms';

export type { ActiveSim };

/** The owner's choice of SIM for customer SMS (phones with two SIMs). */
export type SavedSim = { subscriptionId: number; slotIndex: number; carrierName: string };

const SAVED_SIM_KEY = '@kaapy/sms-sim';

/** What to send with, decided fresh before every send. */
export type SimDecision =
  | { kind: 'use'; subscriptionId: number }
  /** Two or more SIMs and no valid saved choice: the owner has to pick. */
  | { kind: 'ask'; sims: ActiveSim[] }
  /** No active SIM at all. */
  | { kind: 'none' };

/** "SIM 1 · Jio" */
export function simLabel(sim: { slotIndex: number; carrierName: string }): string {
  const carrier = sim.carrierName.trim();
  return carrier ? `SIM ${sim.slotIndex + 1} · ${carrier}` : `SIM ${sim.slotIndex + 1}`;
}

export async function getSimInventory(): Promise<SimInventory> {
  if (Platform.OS !== 'android' || !NativeKaapySms) {
    return { canList: false, defaultSmsSubscriptionId: -1, sims: [] };
  }
  try {
    return await NativeKaapySms.getActiveSims();
  } catch {
    return { canList: false, defaultSmsSubscriptionId: -1, sims: [] };
  }
}

export async function loadSavedSim(): Promise<SavedSim | null> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_SIM_KEY);
    return raw ? (JSON.parse(raw) as SavedSim) : null;
  } catch {
    return null;
  }
}

export async function saveSim(sim: ActiveSim): Promise<void> {
  const saved: SavedSim = {
    carrierName: sim.carrierName,
    slotIndex: sim.slotIndex,
    subscriptionId: sim.subscriptionId,
  };
  await AsyncStorage.setItem(SAVED_SIM_KEY, JSON.stringify(saved)).catch(() => undefined);
}

/**
 * Which subscription to send with. Never the implicit default SmsManager:
 * - one active SIM: that one;
 * - two or more: the saved choice if it is still active (ids can change after a
 *   SIM swap, so it's checked every time), otherwise ask;
 * - SIMs can't be listed (READ_PHONE_STATE denied): the system default SMS SIM,
 *   which the native side rejects as 'sim_not_ready' if there is none.
 */
export async function decideSim(): Promise<SimDecision> {
  const inventory = await getSimInventory();
  if (!inventory.canList) {
    return { kind: 'use', subscriptionId: inventory.defaultSmsSubscriptionId };
  }
  if (inventory.sims.length === 0) return { kind: 'none' };
  if (inventory.sims.length === 1) return { kind: 'use', subscriptionId: inventory.sims[0].subscriptionId };

  const saved = await loadSavedSim();
  const stillActive = saved && inventory.sims.find((sim) => sim.subscriptionId === saved.subscriptionId);
  return stillActive
    ? { kind: 'use', subscriptionId: stillActive.subscriptionId }
    : { kind: 'ask', sims: inventory.sims };
}

// --- The one SIM picker sheet (rendered by SimPickerHost) -------------------

type PickerRequest = { sims: ActiveSim[]; resolve: (sim: ActiveSim | null) => void };
type PickerListener = (request: PickerRequest | null) => void;

let listener: PickerListener | null = null;
let current: PickerRequest | null = null;

/** Called by SimPickerHost; only one host is mounted (while logged in). */
export function registerSimPicker(nextListener: PickerListener): () => void {
  listener = nextListener;
  if (current) nextListener(current);
  return () => {
    if (listener === nextListener) listener = null;
  };
}

/**
 * Shows the "Send messages from which SIM?" sheet and resolves with the
 * picked SIM (also saved), or null if dismissed or no host is mounted.
 */
export function requestSimChoice(sims: ActiveSim[]): Promise<ActiveSim | null> {
  if (!listener) return Promise.resolve(null);
  // One sheet at a time: a second request joins the one already open.
  if (current) {
    const open = current;
    return new Promise((resolve) => {
      const previous = open.resolve;
      open.resolve = (sim) => {
        previous(sim);
        resolve(sim);
      };
    });
  }
  return new Promise((resolve) => {
    current = {
      resolve: (sim) => {
        current = null;
        listener?.(null);
        if (sim) saveSim(sim);
        resolve(sim);
      },
      sims,
    };
    listener?.(current);
  });
}

/** Test hook. */
export function resetSimChoiceForTests(): void {
  listener = null;
  current = null;
}
