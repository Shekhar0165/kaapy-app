import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeEventEmitter, Platform } from 'react-native';

import NativeKaapySms from '../../specs/NativeKaapySms';
import { parseApiError } from '../api/errors';
import {
  emitNotificationUpdated,
  reportNotification,
  SMS_RESULTS,
  type SmsResult,
} from '../api/notifications';
import { uuidV4 } from '../utils/id';
import { decideSim, requestSimChoice } from './simChoice';

// Sends each entry's notification SMS from the owner's SIM, then reports the
// result so the backend can fall back to email. Lives outside any screen, so a
// send keeps going if the owner leaves Add entry right after saving.
//
// Rules: an SMS is attempted at most once per entry (a record is written
// before sending); after a crash mid-send we report 'unknown' and never resend;
// a result that could not be reported waits in a local queue.
// Privacy: phone numbers and message text are never stored or logged here.

const KEY_PREFIX = '@kaapy/sms/';
const keyFor = (transactionId: string) => `${KEY_PREFIX}${transactionId}`;

type SmsRecord =
  // Waiting for the owner to pick a SIM (nothing has been sent yet).
  | { transactionId: string; state: 'choosing' }
  | { transactionId: string; state: 'attempting' }
  | { transactionId: string; state: 'result'; smsResult: SmsResult; smsErrorCode?: number }
  // Reported (or impossible to report): kept so the entry is never texted again.
  | { transactionId: string; state: 'done'; doneAt: number };

// Done markers only need to outlive any realistic retry of the same entry.
const DONE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const markDone = (transactionId: string) =>
  writeRecord({ doneAt: Date.now(), state: 'done', transactionId });

// Entries being sent right now in this app process (not crashed, just busy).
const inFlight = new Set<string>();
let recovered = false;
let flushing: Promise<void> | null = null;

async function readRecord(transactionId: string): Promise<SmsRecord | null> {
  const raw = await AsyncStorage.getItem(keyFor(transactionId)).catch(() => null);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SmsRecord;
  } catch {
    return null;
  }
}

function writeRecord(record: SmsRecord): Promise<void> {
  return AsyncStorage.setItem(keyFor(record.transactionId), JSON.stringify(record));
}

function asSmsResult(value: string): SmsResult {
  return (SMS_RESULTS as readonly string[]).includes(value) ? (value as SmsResult) : 'generic_failure';
}

type SendOutcome = { smsResult: SmsResult; smsErrorCode?: number };

// Kaapy's own codes (same as the native module) for outcomes decided in JS.
const CODE_NO_SUBSCRIPTION = 903;
const CODE_UNEXPECTED = 904;
const CODE_NO_SIM = 907;

async function sendFromSim(
  phone: string,
  text: string,
  transactionId: string,
  subscriptionId: number,
): Promise<SendOutcome> {
  if (!NativeKaapySms) return { smsErrorCode: CODE_UNEXPECTED, smsResult: 'generic_failure' };
  try {
    const { result, errorCode } = await NativeKaapySms.sendSms(phone, text, transactionId, subscriptionId);
    const code = Number.isInteger(errorCode) && errorCode >= 0 && errorCode <= 999 ? errorCode : undefined;
    return { smsErrorCode: code, smsResult: asSmsResult(result) };
  } catch {
    return { smsErrorCode: CODE_UNEXPECTED, smsResult: 'generic_failure' };
  }
}

/** Picks the SIM (asking only when needed), then sends. Android only. */
async function chooseSimAndSend(params: {
  transactionId: string;
  phone: string;
  text: string;
}): Promise<SendOutcome> {
  const decision = await decideSim();
  if (decision.kind === 'none') return { smsErrorCode: CODE_NO_SIM, smsResult: 'no_sim' };

  let subscriptionId: number;
  if (decision.kind === 'ask') {
    // Shown after the entry is saved; never blocks saving. Dismissed: email fallback.
    const picked = await requestSimChoice(decision.sims);
    if (!picked) return { smsErrorCode: CODE_NO_SUBSCRIPTION, smsResult: 'sim_not_ready' };
    subscriptionId = picked.subscriptionId;
  } else {
    subscriptionId = decision.subscriptionId;
  }

  await writeRecord({ state: 'attempting', transactionId: params.transactionId });
  return sendFromSim(params.phone, params.text, params.transactionId, subscriptionId);
}

export type TestSmsOutcome = { result: SmsResult; errorCode?: number };

/**
 * Settings > "Send a test SMS": the same SIM choice and native sender as real
 * customer messages, but nothing is stored, reported to the server or emailed.
 */
export async function sendTestSms(phone: string, text: string): Promise<TestSmsOutcome> {
  if (Platform.OS !== 'android' || !NativeKaapySms) {
    return { errorCode: CODE_UNEXPECTED, result: 'unsupported_platform' };
  }
  const decision = await decideSim();
  if (decision.kind === 'none') return { errorCode: CODE_NO_SIM, result: 'no_sim' };
  let subscriptionId: number;
  if (decision.kind === 'ask') {
    const picked = await requestSimChoice(decision.sims);
    if (!picked) return { errorCode: CODE_NO_SUBSCRIPTION, result: 'sim_not_ready' };
    subscriptionId = picked.subscriptionId;
  } else {
    subscriptionId = decision.subscriptionId;
  }
  const { smsResult, smsErrorCode } = await sendFromSim(phone, text, `test-${uuidV4()}`, subscriptionId);
  return { errorCode: smsErrorCode, result: smsResult };
}

/**
 * Reports one stored result. Removes the record when the backend accepted it,
 * or when it never can (the entry is gone or belongs to another account).
 */
async function reportStored(
  transactionId: string,
  smsResult: SmsResult,
  smsErrorCode?: number,
): Promise<void> {
  try {
    const state = await reportNotification(transactionId, {
      smsResult,
      ...(smsErrorCode === undefined ? {} : { smsErrorCode }),
    });
    await markDone(transactionId);
    emitNotificationUpdated(state);
  } catch (error) {
    const { status } = parseApiError(error);
    const permanent =
      status !== null && status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429;
    if (permanent) await markDone(transactionId).catch(() => undefined);
    // Otherwise (offline, 5xx, logged out) keep it for the next flush.
  }
}

/**
 * Notify the customer of a just-saved entry. Fire and forget: never throws,
 * never shows anything to the owner.
 */
export async function notifyCustomer(params: {
  transactionId: string;
  phone: string;
  text: string;
}): Promise<void> {
  const { transactionId } = params;
  // Claim synchronously, before any await, so two calls can't both pass the checks.
  if (inFlight.has(transactionId)) return;
  inFlight.add(transactionId);

  try {
    // Never send twice for the same entry, whatever happened before.
    if (await readRecord(transactionId)) return;
    await writeRecord({ state: 'choosing', transactionId });

    const outcome: SendOutcome =
      Platform.OS === 'android'
        ? await chooseSimAndSend(params)
        : { smsResult: 'unsupported_platform' };
    await writeRecord({ ...outcome, state: 'result', transactionId });
    inFlight.delete(transactionId);
    await reportStored(transactionId, outcome.smsResult, outcome.smsErrorCode);
  } catch {
    // Storage failure: the stored state (if any) is handled by the next flush.
  } finally {
    inFlight.delete(transactionId);
  }
}

/**
 * Reports everything still waiting. On the first run after app start, an
 * entry left 'attempting' means the app died mid-send: report 'unknown' and
 * do NOT resend (the SMS may have gone out).
 */
export function flushPendingReports(): Promise<void> {
  flushing ??= (async () => {
    try {
      const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(KEY_PREFIX));
      for (const key of keys) {
        const record = await readRecord(key.slice(KEY_PREFIX.length));
        if (!record) {
          await AsyncStorage.removeItem(key);
          continue;
        }
        if (record.state === 'done') {
          if (Date.now() - record.doneAt > DONE_TTL_MS) await AsyncStorage.removeItem(key);
          continue;
        }
        if (record.state === 'choosing' || record.state === 'attempting') {
          if (recovered || inFlight.has(record.transactionId)) continue;
          // App died mid-way. 'choosing': nothing was sent, so email may follow.
          // 'attempting': the SMS may have gone out, so report 'unknown'.
          const smsResult: SmsResult = record.state === 'choosing' ? 'sim_not_ready' : 'unknown';
          await writeRecord({ smsResult, state: 'result', transactionId: record.transactionId });
          await reportStored(record.transactionId, smsResult);
        } else {
          await reportStored(record.transactionId, record.smsResult, record.smsErrorCode);
        }
      }
      // Only after a full pass: later flushes leave 'attempting' records alone.
      recovered = true;
    } catch {
      // Try again (including crash recovery) on the next flush.
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

let deliverySubscription: { remove: () => void } | null = null;

/** Forwards optional SMS delivery reports to the backend (best effort). */
export function startDeliveryReports(): () => void {
  if (Platform.OS !== 'android' || !NativeKaapySms || deliverySubscription) return () => undefined;
  const emitter = new NativeEventEmitter(
    NativeKaapySms as unknown as ConstructorParameters<typeof NativeEventEmitter>[0],
  );
  deliverySubscription = emitter.addListener('KaapySmsDelivered', (event: { requestId?: string }) => {
    if (!event?.requestId) return;
    reportNotification(event.requestId, { delivered: true })
      .then(emitNotificationUpdated)
      .catch(() => undefined);
  });
  return () => {
    deliverySubscription?.remove();
    deliverySubscription = null;
  };
}

/** Test hook: forget in-memory state between tests. */
export function resetSmsNotifierForTests(): void {
  inFlight.clear();
  recovered = false;
  flushing = null;
  deliverySubscription?.remove();
  deliverySubscription = null;
}
