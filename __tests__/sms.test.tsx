import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, PermissionsAndroid, Platform } from 'react-native';

import * as notificationsApi from '../src/api/notifications';
import { emitNotificationUpdated } from '../src/api/notifications';
import * as customersApi from '../src/api/customers';
import * as shopApi from '../src/api/shop';
import * as transactionsApi from '../src/api/transactions';
import type { ApiTransaction } from '../src/api/transactions';
import { SimPickerHost } from '../src/components/SimPickerHost';
import { LedgerScreen } from '../src/screens/LedgerScreen';
import { ProfileScreen } from '../src/screens/ProfileScreen';
import { resetSimChoiceForTests, saveSim, simLabel } from '../src/services/simChoice';
import {
  flushPendingReports,
  notifyCustomer,
  resetSmsNotifierForTests,
} from '../src/services/smsNotifier';
import { ensureSmsPermission, resetSmsPermissionForTests } from '../src/services/smsPermission';
import { apiError, makeNavigation, render } from '../test-utils/render';

const mockSendSms = jest.fn();
const mockGetActiveSims = jest.fn();
jest.mock('../specs/NativeKaapySms', () => ({
  __esModule: true,
  default: {
    addListener: jest.fn(),
    getActiveSims: (...args: unknown[]) => mockGetActiveSims(...args),
    removeListeners: jest.fn(),
    sendSms: (...args: unknown[]) => mockSendSms(...args),
  },
}));
jest.mock('../src/api/notifications', () => ({
  ...jest.requireActual('../src/api/notifications'),
  reportNotification: jest.fn(),
}));
jest.mock('../src/api/shop');
jest.mock('../src/api/transactions');
jest.mock('../src/api/customers', () => ({
  ...jest.requireActual('../src/api/customers'),
  fetchCustomer: jest.fn(),
  getCachedCustomer: jest.fn(() => undefined),
}));

const report = jest.mocked(notificationsApi.reportNotification);
const originalOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value: os });

jest.setTimeout(30000);

const JIO = { carrierName: 'Jio', slotIndex: 0, subscriptionId: 3 };
const AIRTEL = { carrierName: 'Airtel', slotIndex: 1, subscriptionId: 7 };
const oneSim = { canList: true, defaultSmsSubscriptionId: 3, sims: [JIO] };
const twoSims = { canList: true, defaultSmsSubscriptionId: -1, sims: [JIO, AIRTEL] };

const state = (overrides: Partial<notificationsApi.NotificationState> = {}) => ({
  emailSent: false,
  smsDelivered: false,
  smsErrorCode: null,
  smsResult: 'sent' as const,
  status: 'sms_sent' as const,
  transactionId: 'tx1',
  ...overrides,
});

const params = { phone: '+919876543210', text: 'Sharma: Rs.500 added', transactionId: 'tx1' };
const sent = { errorCode: 0, result: 'sent' };

beforeEach(async () => {
  jest.clearAllMocks();
  mockSendSms.mockReset();
  mockGetActiveSims.mockReset();
  mockGetActiveSims.mockResolvedValue(oneSim);
  report.mockReset();
  await AsyncStorage.clear();
  resetSmsNotifierForTests();
  resetSmsPermissionForTests();
  resetSimChoiceForTests();
  setOS('android');
});

afterAll(() => setOS(originalOS));

describe('smsNotifier', () => {
  test('one SIM: sends the server text through that subscription, reports, marks done', async () => {
    mockSendSms.mockResolvedValue(sent);
    report.mockResolvedValue(state());
    const updates: unknown[] = [];
    const stop = notificationsApi.onNotificationUpdated((update) => updates.push(update));

    await notifyCustomer(params);

    expect(mockSendSms).toHaveBeenCalledWith('+919876543210', 'Sharma: Rs.500 added', 'tx1', 3);
    expect(report).toHaveBeenCalledWith('tx1', { smsErrorCode: 0, smsResult: 'sent' });
    expect(JSON.parse((await AsyncStorage.getItem('@kaapy/sms/tx1')) ?? '{}').state).toBe('done');
    expect(updates).toEqual([state()]);

    // A later call for the same entry (e.g. a replayed save) never resends.
    await notifyCustomer(params);
    expect(mockSendSms).toHaveBeenCalledTimes(1);
    stop();
  });

  test('forwards the native result and numeric error code', async () => {
    mockSendSms.mockResolvedValue({ errorCode: 1, result: 'generic_failure' });
    report.mockResolvedValue(state({ smsErrorCode: 1, smsResult: 'generic_failure', status: 'email_sent' }));
    await notifyCustomer(params);
    expect(report).toHaveBeenCalledWith('tx1', { smsErrorCode: 1, smsResult: 'generic_failure' });
  });

  test.each([
    [{ errorCode: 5, result: 'limit_exceeded' }, 'limit_exceeded', 5],
    [{ errorCode: 901, result: 'invalid_number' }, 'invalid_number', 901],
    [{ errorCode: 906, result: 'sim_not_ready' }, 'sim_not_ready', 906],
    [{ errorCode: 77, result: 'brand_new_value' }, 'generic_failure', 77],
    [{ errorCode: 5000, result: 'no_service' }, 'no_service', undefined],
  ])('maps native %j', async (native, smsResult, smsErrorCode) => {
    mockSendSms.mockResolvedValue(native);
    report.mockResolvedValue(state());
    await notifyCustomer(params);
    expect(report).toHaveBeenCalledWith(
      'tx1',
      smsErrorCode === undefined ? { smsResult } : { smsErrorCode, smsResult },
    );
  });

  test('never sends twice for the same entry', async () => {
    mockSendSms.mockResolvedValue(sent);
    report.mockRejectedValue(apiError(503, {}));

    await Promise.all([notifyCustomer(params), notifyCustomer(params)]);
    await notifyCustomer(params);

    expect(mockSendSms).toHaveBeenCalledTimes(1);
  });

  test('a native crash becomes generic_failure with code 904', async () => {
    mockSendSms.mockRejectedValue(new Error('boom'));
    report.mockResolvedValue(state());
    await notifyCustomer(params);
    expect(report).toHaveBeenLastCalledWith('tx1', { smsErrorCode: 904, smsResult: 'generic_failure' });
  });

  test('no active SIM: no_sim without trying to send', async () => {
    mockGetActiveSims.mockResolvedValue({ canList: true, defaultSmsSubscriptionId: -1, sims: [] });
    report.mockResolvedValue(state());
    await notifyCustomer(params);
    expect(mockSendSms).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith('tx1', { smsErrorCode: 907, smsResult: 'no_sim' });
  });

  test('READ_PHONE_STATE denied: falls back to the default SMS subscription', async () => {
    mockGetActiveSims.mockResolvedValue({ canList: false, defaultSmsSubscriptionId: 9, sims: [] });
    mockSendSms.mockResolvedValue(sent);
    report.mockResolvedValue(state());
    await notifyCustomer(params);
    expect(mockSendSms).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'tx1', 9);
  });

  test('iOS reports unsupported_platform without trying to send', async () => {
    setOS('ios');
    report.mockResolvedValue(state({ smsResult: 'unsupported_platform', status: 'email_sent' }));
    await notifyCustomer(params);
    expect(mockSendSms).not.toHaveBeenCalled();
    expect(mockGetActiveSims).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith('tx1', { smsResult: 'unsupported_platform' });
  });

  test('offline: the result is queued and reported later, without resending', async () => {
    mockSendSms.mockResolvedValue(sent);
    report.mockRejectedValueOnce(new Error('Network Error'));
    await notifyCustomer(params);
    expect(JSON.parse((await AsyncStorage.getItem('@kaapy/sms/tx1')) ?? '{}')).toEqual({
      smsErrorCode: 0,
      smsResult: 'sent',
      state: 'result',
      transactionId: 'tx1',
    });

    report.mockResolvedValue(state());
    await flushPendingReports();
    expect(report).toHaveBeenLastCalledWith('tx1', { smsErrorCode: 0, smsResult: 'sent' });
    expect(JSON.parse((await AsyncStorage.getItem('@kaapy/sms/tx1')) ?? '{}').state).toBe('done');
    expect(mockSendSms).toHaveBeenCalledTimes(1);
  });

  test('killed while sending: next launch reports unknown and never resends', async () => {
    await AsyncStorage.setItem('@kaapy/sms/tx9', JSON.stringify({ state: 'attempting', transactionId: 'tx9' }));
    report.mockResolvedValue(state({ smsResult: 'unknown', status: 'email_sent', transactionId: 'tx9' }));

    await flushPendingReports();
    await notifyCustomer({ ...params, transactionId: 'tx9' });

    expect(report).toHaveBeenCalledWith('tx9', { smsResult: 'unknown' });
    expect(mockSendSms).not.toHaveBeenCalled();
  });

  test('killed while choosing a SIM: next launch reports sim_not_ready (nothing was sent)', async () => {
    await AsyncStorage.setItem('@kaapy/sms/tx8', JSON.stringify({ state: 'choosing', transactionId: 'tx8' }));
    report.mockResolvedValue(state({ transactionId: 'tx8' }));
    await flushPendingReports();
    expect(report).toHaveBeenCalledWith('tx8', { smsResult: 'sim_not_ready' });
    expect(mockSendSms).not.toHaveBeenCalled();
  });

  test('a result the backend rejects for good (404) stops being retried', async () => {
    mockSendSms.mockResolvedValue(sent);
    report.mockRejectedValue(apiError(404, {}));
    await notifyCustomer(params);
    await flushPendingReports();
    expect(report).toHaveBeenCalledTimes(1);
  });

  test('logged out (401) keeps the result for later', async () => {
    mockSendSms.mockResolvedValue(sent);
    report.mockRejectedValue(apiError(401, {}));
    await notifyCustomer(params);
    expect(JSON.parse((await AsyncStorage.getItem('@kaapy/sms/tx1')) ?? '{}').state).toBe('result');
  });
});

describe('two SIMs', () => {
  async function withPicker() {
    return render(<SimPickerHost />, { withShop: false });
  }

  test('asks once after saving, then reuses the saved SIM', async () => {
    mockGetActiveSims.mockResolvedValue(twoSims);
    mockSendSms.mockResolvedValue(sent);
    report.mockResolvedValue(state());
    const picker = await withPicker();

    let pending!: Promise<void>;
    await ReactTestRenderer.act(async () => {
      pending = notifyCustomer(params);
    });
    // The sheet is up; the entry is already saved and nothing has been sent yet.
    expect(picker.text()).toContain('Send messages from which SIM?');
    expect(picker.text()).toContain('SIM 1 · Jio');
    expect(picker.text()).toContain('SIM 2 · Airtel');
    expect(picker.text()).toContain('You can change this later in Settings');
    expect(mockSendSms).not.toHaveBeenCalled();

    await picker.press('Use SIM 2 · Airtel');
    await ReactTestRenderer.act(async () => {
      await pending;
    });
    expect(mockSendSms).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), 'tx1', 7);

    // Next entry: no sheet, same SIM.
    await ReactTestRenderer.act(async () => {
      await notifyCustomer({ ...params, transactionId: 'tx2' });
    });
    expect(mockSendSms).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), 'tx2', 7);
    expect(picker.text()).not.toContain('Send messages from which SIM?');
  });

  test('dismissing the sheet reports sim_not_ready (email fallback), nothing sent', async () => {
    mockGetActiveSims.mockResolvedValue(twoSims);
    report.mockResolvedValue(state());
    const picker = await withPicker();

    let pending!: Promise<void>;
    await ReactTestRenderer.act(async () => {
      pending = notifyCustomer(params);
    });
    await picker.press('Close');
    await ReactTestRenderer.act(async () => {
      await pending;
    });

    expect(mockSendSms).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith('tx1', { smsErrorCode: 903, smsResult: 'sim_not_ready' });
  });

  test('a saved SIM that is no longer active (swapped) means asking again', async () => {
    await saveSim({ carrierName: 'Vi', slotIndex: 1, subscriptionId: 99 });
    mockGetActiveSims.mockResolvedValue(twoSims);
    report.mockResolvedValue(state());
    const picker = await withPicker();

    let pending!: Promise<void>;
    await ReactTestRenderer.act(async () => {
      pending = notifyCustomer(params);
    });
    expect(picker.text()).toContain('Send messages from which SIM?');
    await picker.press('Use SIM 1 · Jio');
    mockSendSms.mockResolvedValue(sent);
    await ReactTestRenderer.act(async () => {
      await pending;
    });
    expect(mockSendSms).toHaveBeenCalledWith(expect.any(String), expect.any(String), 'tx1', 3);
  });

  test('no picker mounted (e.g. logged out): sim_not_ready, nothing sent', async () => {
    mockGetActiveSims.mockResolvedValue(twoSims);
    report.mockResolvedValue(state());
    await notifyCustomer(params);
    expect(mockSendSms).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith('tx1', { smsErrorCode: 903, smsResult: 'sim_not_ready' });
  });

  test('simLabel shows slot and carrier', () => {
    expect(simLabel(JIO)).toBe('SIM 1 · Jio');
    expect(simLabel({ carrierName: ' ', slotIndex: 1 })).toBe('SIM 2');
  });
});

describe('Profile', () => {
  test('has no SMS SIM row any more (it moved to Settings) and links to Settings', async () => {
    jest.mocked(shopApi).fetchMyShop.mockResolvedValue({
      address: null,
      fullName: 'Rakesh',
      gmail: 'o@gmail.com',
      hasPassword: true,
      id: 's1',
      isGmailVerify: true,
      legacyAddress: null,
      provider: 'gamil' as const,
      shopName: 'Sharma',
    });
    mockGetActiveSims.mockResolvedValue(twoSims);
    const navigation = makeNavigation();
    const screen = await render(<ProfileScreen navigation={navigation} route={{} as any} />);
    expect(screen.text()).not.toContain('SMS SIM');
    await screen.press('Settings');
    expect(navigation.navigate).toHaveBeenCalledWith('Settings');
  });
});

describe('SMS permission', () => {
  const alertChoosing = (text: string) =>
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.text === text)?.onPress?.();
    });

  test('both already granted: no explanation, no prompt', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    const alert = alertChoosing('Continue');
    expect(await ensureSmsPermission()).toBe(true);
    expect(alert).not.toHaveBeenCalled();
  });

  test('explains first, asks for SMS and phone state together, once per session', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    const alert = alertChoosing('Continue');
    const request = jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE]: 'denied',
      [PermissionsAndroid.PERMISSIONS.SEND_SMS]: 'granted',
    } as never);

    expect(await ensureSmsPermission()).toBe(true);
    expect(alert).toHaveBeenCalledWith(
      'Send SMS to your customers?',
      'Kaapy sends a message to your customer from your SIM. Your carrier may charge for SMS. ' +
        'Kaapy needs to know which SIM to use to send messages to your customers.',
      expect.any(Array),
      expect.any(Object),
    );
    expect(request).toHaveBeenCalledWith([
      PermissionsAndroid.PERMISSIONS.SEND_SMS,
      PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
    ]);

    await ensureSmsPermission();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
  });

  test('"Don\'t ask again" on SMS is respected in later sessions', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    const alert = alertChoosing('Continue');
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE]: 'denied',
      [PermissionsAndroid.PERMISSIONS.SEND_SMS]: 'never_ask_again',
    } as never);
    await ensureSmsPermission();

    resetSmsPermissionForTests(); // a new app session
    expect(await ensureSmsPermission()).toBe(false);
    expect(alert).toHaveBeenCalledTimes(1);
  });

  test('"Not now" never reaches the system dialog; iOS never asks', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    alertChoosing('Not now');
    const request = jest.spyOn(PermissionsAndroid, 'requestMultiple');
    expect(await ensureSmsPermission()).toBe(false);
    expect(request).not.toHaveBeenCalled();

    setOS('ios');
    resetSmsPermissionForTests();
    expect(await ensureSmsPermission()).toBe(false);
  });
});

describe('Ledger notification label', () => {
  function tx(id: string, status: ApiTransaction['notification']['status']): ApiTransaction {
    return {
      amount: 50000,
      balanceAfter: 50000,
      createdAt: new Date().toISOString(),
      customerId: 'c1',
      id,
      note: null,
      notification: { smsDelivered: false, status },
      type: 'gave',
    };
  }

  test('shows quiet labels and updates a row when the status changes', async () => {
    jest.mocked(shopApi).fetchMyShop.mockResolvedValue({
      address: null,
      fullName: 'Rakesh',
      gmail: 'o@gmail.com',
      hasPassword: true,
      id: 's1',
      isGmailVerify: true,
      legacyAddress: null,
      provider: 'gamil',
      shopName: 'Sharma',
    });
    jest.mocked(customersApi).fetchCustomer.mockResolvedValue({
      balance: 50000,
      createdAt: '2026-10-01T00:00:00.000Z',
      email: null,
      id: 'c1',
      lastEntryAt: null,
      name: 'Ramesh Kumar',
      phone: '+919876543210',
      updatedAt: '2026-10-01T00:00:00.000Z',
    });
    jest.mocked(transactionsApi).fetchTransactions.mockResolvedValue({
      balance: 50000,
      items: [
        tx('p', 'pending'),
        tx('s', 'sms_sent'),
        tx('e', 'email_sent'),
        tx('n', 'not_delivered'),
        tx('u', 'unknown'),
      ],
      nextCursor: null,
    });
    const screen = await render(
      <LedgerScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1' } } as any} />,
    );

    const text = screen.text();
    expect(text).toContain('Sending...');
    expect(text).toContain('SMS sent');
    expect(text).toContain('Email sent');
    expect(text).toContain('Not delivered');
    expect(text.match(/Sending\.\.\./g)).toHaveLength(1);

    await ReactTestRenderer.act(async () => {
      emitNotificationUpdated(state({ status: 'email_sent', transactionId: 'p' }));
    });
    expect(screen.text()).not.toContain('Sending...');
    expect(screen.text().match(/Email sent/g)).toHaveLength(2);
  });
});
