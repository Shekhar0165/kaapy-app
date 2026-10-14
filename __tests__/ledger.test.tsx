import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, PermissionsAndroid, Platform } from 'react-native';
import Contacts, { type Contact } from 'react-native-contacts';
import AsyncStorage from '@react-native-async-storage/async-storage';

import * as customersApi from '../src/api/customers';
import type { ApiCustomer } from '../src/api/customers';
import * as shopApi from '../src/api/shop';
import * as transactionsApi from '../src/api/transactions';
import type { ApiTransaction } from '../src/api/transactions';
import * as contactsService from '../src/services/contacts';
import { notifyCustomer } from '../src/services/smsNotifier';
import { AddEntryScreen } from '../src/screens/AddEntryScreen';
import { ContactPickerScreen } from '../src/screens/ContactPickerScreen';
import { LedgerScreen } from '../src/screens/LedgerScreen';
import { formatIstDateTime, istDayKey, istDayLabel } from '../src/utils/datetime';
import { uuidV4 } from '../src/utils/id';
import { parseRupeesToPaise, sanitizeRupeeInput } from '../src/utils/money';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/transactions');
jest.mock('../src/services/smsNotifier', () => ({ notifyCustomer: jest.fn(async () => undefined) }));
jest.mock('../src/api/customers', () => ({
  ...jest.requireActual('../src/api/customers'),
  fetchCustomer: jest.fn(),
  getCachedCustomer: jest.fn(() => undefined),
}));

const customers = jest.mocked(customersApi);
const transactions = jest.mocked(transactionsApi);
const mockedContacts = jest.mocked(Contacts);

jest.setTimeout(30000);

function customer(overrides: Partial<ApiCustomer> = {}): ApiCustomer {
  return {
    balance: 0,
    createdAt: '2026-10-01T10:00:00.000Z',
    email: null,
    id: 'c1',
    lastEntryAt: null,
    name: 'Ramesh Kumar',
    phone: '+919876543210',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  };
}

function entry(overrides: Partial<ApiTransaction>): ApiTransaction {
  return {
    amount: 120000,
    balanceAfter: 465000,
    createdAt: new Date().toISOString(),
    customerId: 'c1',
    id: 't1',
    note: null,
    notification: { smsDelivered: false, status: 'sms_sent' },
    type: 'gave',
    ...overrides,
  };
}

const settle = (ms = 50) =>
  ReactTestRenderer.act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
  });

beforeEach(() => {
  jest.clearAllMocks();
  customers.fetchCustomer.mockReset();
  transactions.fetchTransactions.mockReset();
  transactions.createTransaction.mockReset();
  jest.mocked(shopApi).fetchMyShop.mockResolvedValue({
    address: null,
    fullName: 'Rakesh Sharma',
    gmail: 'owner@gmail.com',
    hasPassword: true,
    id: 'shop-1',
    isGmailVerify: true,
    legacyAddress: null,
    provider: 'gamil',
    shopName: 'Sharma General Store',
  });
});

describe('money input', () => {
  test.each([
    ['500', 50000],
    ['500.5', 50050],
    ['500.05', 50005],
    ['0.29', 29],
    ['1,200.75', 120075],
    ['10000000', 1_000_000_000],
  ])('parseRupeesToPaise(%s) = %i', (input, paise) => {
    expect(parseRupeesToPaise(input)).toBe(paise);
  });

  test.each(['', '0', '0.00', '-5', '1.234', 'abc', '10000000.01', '1e3'])(
    'parseRupeesToPaise(%j) is invalid',
    (input) => {
      expect(parseRupeesToPaise(input)).toBeNull();
    },
  );

  test.each([
    ['12a3', '123'],
    ['007', '7'],
    ['.5', '0.5'],
    ['1.2.3', '1.23'],
    ['5.678', '5.67'],
  ])('sanitizeRupeeInput(%s) = %s', (input, expected) => {
    expect(sanitizeRupeeInput(input)).toBe(expected);
  });
});

describe('IST display', () => {
  test('formats UTC as India time', () => {
    expect(formatIstDateTime('2026-10-14T06:13:00.000Z')).toBe('14 Oct 2026, 11:43 AM');
    expect(formatIstDateTime('2026-10-13T18:45:00.000Z')).toBe('14 Oct 2026, 12:15 AM');
    expect(formatIstDateTime('2026-10-14T12:00:00.000Z')).toBe('14 Oct 2026, 5:30 PM');
  });

  test('groups by the India calendar day, not UTC', () => {
    // 11:30 PM UTC on the 13th is already the 14th in India.
    expect(istDayKey('2026-10-13T23:30:00.000Z')).toBe('2026-10-14');
    const now = new Date('2026-10-14T06:00:00.000Z');
    expect(istDayLabel('2026-10-14', now)).toBe('Today');
    expect(istDayLabel('2026-10-13', now)).toBe('Yesterday');
    expect(istDayLabel('2026-10-02', now)).toBe('2 Oct 2026');
  });

  test('uuidV4 has the v4 shape and does not repeat', () => {
    const ids = new Set(Array.from({ length: 500 }, uuidV4));
    expect(ids.size).toBe(500);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });
});

describe('Ledger', () => {
  test('shows the real customer, email, balance and entries grouped by day', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ email: 'ramesh@example.com' }));
    transactions.fetchTransactions.mockResolvedValue({
      balance: 465000,
      items: [
        entry({ balanceAfter: 465000, id: 't2', note: 'Rice 5 kg' }),
        entry({
          amount: 30000,
          balanceAfter: -5000,
          createdAt: '2026-10-02T05:00:00.000Z',
          id: 't1',
          type: 'got',
        }),
      ],
      nextCursor: null,
    });
    const screen = await render(
      <LedgerScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1' } } as any} />,
    );

    const text = screen.text();
    expect(text).toContain('Ramesh Kumar');
    expect(text).toContain('+91 98765 43210');
    expect(text).toContain('ramesh@example.com');
    expect(text).toContain('Ramesh owes you');
    expect(text).toContain('₹4,650');
    expect(text).toContain('Today');
    expect(text).toContain('2 Oct 2026');
    expect(text).toContain('You gave');
    expect(text).toContain('Rice 5 kg');
    expect(text).toContain('Bal ₹4,650');
    expect(text).toContain('You got');
    expect(text).toContain('Advance ₹50');
  });

  test('shows the empty state', async () => {
    customers.fetchCustomer.mockResolvedValue(customer());
    transactions.fetchTransactions.mockResolvedValue({ balance: 0, items: [], nextCursor: null });
    const screen = await render(
      <LedgerScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1' } } as any} />,
    );
    expect(screen.text()).toContain('No entries yet');
  });

  test('loads older entries with the cursor', async () => {
    customers.fetchCustomer.mockResolvedValue(customer());
    transactions.fetchTransactions
      .mockResolvedValueOnce({ balance: 0, items: [entry({ id: 't2' })], nextCursor: 'CURSOR' })
      .mockResolvedValueOnce({ balance: 0, items: [entry({ id: 't1', note: 'Older' })], nextCursor: null });
    const screen = await render(
      <LedgerScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1' } } as any} />,
    );

    const list = screen.root.findAll((node) => typeof node.props.onEndReached === 'function')[0];
    await ReactTestRenderer.act(async () => {
      list.props.onEndReached();
    });
    expect(transactions.fetchTransactions).toHaveBeenLastCalledWith('c1', { cursor: 'CURSOR', limit: 30 });
    expect(screen.text()).toContain('Older');
  });

  test('shows an error with Retry', async () => {
    customers.fetchCustomer.mockRejectedValueOnce(apiError(500, {})).mockResolvedValue(customer());
    transactions.fetchTransactions.mockResolvedValue({ balance: 0, items: [], nextCursor: null });
    const screen = await render(
      <LedgerScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1' } } as any} />,
    );
    expect(screen.text()).toContain('Something went wrong on our side');
    await screen.pressButton('Try again');
    expect(screen.text()).toContain('No entries yet');
  });
});

function saveResult() {
  return {
    balance: 0,
    customerPhone: '+919876543210',
    hasEmail: false,
    messageText: 'SERVER TEXT',
    transaction: entry({}),
  };
}

describe('Add entry', () => {
  async function openAddEntry(type: 'gave' | 'got' = 'gave') {
    customers.fetchCustomer.mockResolvedValue(customer({ balance: 465000 }));
    transactions.fetchTransactions.mockResolvedValue({ balance: 465000, items: [], nextCursor: null });
    const navigation = makeNavigation();
    const screen = await render(
      <AddEntryScreen navigation={navigation} route={{ params: { customerId: 'c1', type } } as any} />,
    );
    return { navigation, screen };
  }

  test('has no date field, only the automatic-time note', async () => {
    const { screen } = await openAddEntry();
    expect(screen.text()).toContain('Date and time: set automatically when you save');
    expect(() => screen.input('Date')).toThrow();
  });

  test('save is disabled until the amount is valid', async () => {
    const { screen } = await openAddEntry();
    const disabled = () => screen.findButton('Save entry').props.accessibilityState?.disabled;
    expect(disabled()).toBe(true);
    await screen.type('Amount in rupees', '0');
    expect(disabled()).toBe(true);
    await screen.type('Amount in rupees', '500.5');
    expect(disabled()).toBe(false);
  });

  test('says what the customer will get; the real text always comes from the server', async () => {
    const { screen } = await openAddEntry();
    await screen.type('Amount in rupees', '500.50');
    expect(screen.text()).toContain('Ramesh will get a message with the amount and the total due.');
    expect(screen.text()).not.toContain('Rs.');
  });

  test('sends paise, no date, and one clientRequestId; then goes back and refreshes', async () => {
    transactions.createTransaction.mockResolvedValue({
      balance: 515050,
      customerPhone: '+919876543210',
      hasEmail: false,
      messageText: 'SERVER TEXT',
      transaction: entry({
        amount: 50050,
        id: 'saved-1',
        notification: { smsDelivered: false, status: 'pending' },
      }),
    });
    const { navigation, screen } = await openAddEntry();
    await screen.type('Amount in rupees', '500.50');
    await screen.type('Item or note', '  Tea, biscuits ');

    const save = screen.findButton('Save entry');
    await ReactTestRenderer.act(async () => {
      save.props.onPress();
      save.props.onPress();
    });

    expect(transactions.createTransaction).toHaveBeenCalledTimes(1);
    const [customerId, body] = transactions.createTransaction.mock.calls[0];
    expect(customerId).toBe('c1');
    expect(body).toEqual({
      amountPaise: 50050,
      clientRequestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      note: 'Tea, biscuits',
      type: 'gave',
    });
    expect(Object.keys(body)).not.toContain('date');
    // The SMS goes out with exactly the server's text and phone.
    expect(jest.mocked(notifyCustomer)).toHaveBeenCalledWith({
      phone: '+919876543210',
      text: 'SERVER TEXT',
      transactionId: 'saved-1',
    });
    expect(navigation.goBack).toHaveBeenCalled();
  });

  test('a replayed save of an already-notified entry does not text again', async () => {
    transactions.createTransaction.mockResolvedValue({
      ...saveResult(),
      transaction: entry({ id: 'saved-1', notification: { smsDelivered: false, status: 'sms_sent' } }),
    });
    const { navigation, screen } = await openAddEntry();
    await screen.type('Amount in rupees', '500');
    await screen.pressButton('Save entry');
    expect(jest.mocked(notifyCustomer)).not.toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalled();
  });

  test('a failed save keeps the input and the retry reuses the same clientRequestId', async () => {
    transactions.createTransaction
      .mockRejectedValueOnce(apiError(503, {}))
      .mockResolvedValueOnce({ ...saveResult(), balance: 435000, transaction: entry({ type: 'got' }) });
    const { navigation, screen } = await openAddEntry('got');
    await screen.type('Amount in rupees', '300');
    await screen.pressButton('Save entry');

    expect(screen.text()).toContain('Something went wrong on our side');
    expect(screen.input('Amount in rupees').props.value).toBe('300');
    expect(navigation.goBack).not.toHaveBeenCalled();

    await screen.pressButton('Save entry');
    const [first, second] = transactions.createTransaction.mock.calls;
    expect(second[1].clientRequestId).toBe(first[1].clientRequestId);
    expect(navigation.goBack).toHaveBeenCalled();
  });

  test('a new visit to the screen gets a new clientRequestId', async () => {
    transactions.createTransaction.mockResolvedValue(saveResult());
    const ids: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const { screen } = await openAddEntry();
      await screen.type('Amount in rupees', '10');
      await screen.pressButton('Save entry');
      ids.push(transactions.createTransaction.mock.calls[i][1].clientRequestId);
    }
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe('Contacts', () => {
  const raw = (id: string, name: string, phones: string[], emails: string[] = []) => ({
    emails,
    id,
    name,
    phones,
  });

  test('merges SIM and Google copies of one number, keeps no-account contacts', () => {
    const merged = contactsService.mergeContacts([
      raw('g1', 'Ramesh Kumar', ['+91 98765 43210'], ['Ramesh@Example.com']),
      raw('local1', 'Amit (no account)', ['7000011111']),
      raw('sim:0', 'RAMESH', ['09876543210']),
      raw('sim:1', 'Bina SIM only', ['9000000001']),
      raw('sim:2', '', ['9000000002']),
      raw('g2', 'Bina Rao', ['+919000000001']),
      raw('g3', 'Landline', ['011 2345 6789']),
    ]);

    // A contact with no name anywhere is shown by number (the picker lists those under #).
    expect(merged).toEqual([
      { emails: [], id: 'sim:2', name: '+91 90000 00002', numbers: ['9000000002'] },
      { emails: [], id: 'local1', name: 'Amit (no account)', numbers: ['7000011111'] },
      { emails: [], id: 'sim:1', name: 'Bina SIM only', numbers: ['9000000001'] },
      { emails: ['ramesh@example.com'], id: 'g1', name: 'Ramesh Kumar', numbers: ['9876543210'] },
    ]);
  });

  test('a later record names a contact that only had a number', () => {
    const merged = contactsService.mergeContacts([
      raw('sim:0', '', ['9000000002']),
      raw('g1', 'Sunita Devi', ['+91 90000 00002', '9000000003']),
    ]);
    expect(merged).toEqual([
      { emails: [], id: 'sim:0', name: 'Sunita Devi', numbers: ['9000000002', '9000000003'] },
    ]);
  });

  test('shows our explanation once, then the system permission request', async () => {
    await AsyncStorage.clear();
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.text === 'Continue')?.onPress?.();
    });
    const request = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('granted');

    try {
      expect(await contactsService.requestContactsAccess()).toBe('granted');
      expect(alert).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledWith(
        PermissionsAndroid.PERMISSIONS.READ_CONTACTS,
        expect.any(Object),
      );
      // Order: our explanation before the system request.
      expect(alert.mock.invocationCallOrder[0]).toBeLessThan(request.mock.invocationCallOrder[0]);

      await contactsService.requestContactsAccess();
      expect(alert).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
    }
  });

  test('declining our explanation never reaches the system request', async () => {
    await AsyncStorage.clear();
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.text === 'Not now')?.onPress?.();
    });
    const request = jest.spyOn(PermissionsAndroid, 'request');
    expect(await contactsService.requestContactsAccess()).toBe('denied');
    expect(request).not.toHaveBeenCalled();
  });

  test('the picker lists, expands several numbers and returns the email too', async () => {
    mockedContacts.getAllWithoutPhotos.mockResolvedValueOnce([
      {
        displayName: 'Bina Rao',
        emailAddresses: [{ email: 'bina@example.com', label: 'home' }],
        phoneNumbers: [
          { label: 'mobile', number: '9000000001' },
          { label: 'work', number: '9000000002' },
        ],
        recordID: '2',
      },
      { displayName: 'Amit Shah', phoneNumbers: [{ label: 'mobile', number: '7000011111' }], recordID: '1' },
    ] as unknown as Contact[]);
    const navigation = makeNavigation();
    const screen = await render(<ContactPickerScreen navigation={navigation} route={{} as any} />, {
      withShop: false,
    });
    await settle();

    expect(screen.text()).toContain('Amit Shah');
    await screen.press('Bina Rao, 2 numbers');
    await screen.press('Use +91 90000 00002');
    expect(navigation.popTo).toHaveBeenCalledWith('AddCustomer', {
      contact: { email: 'bina@example.com', name: 'Bina Rao', phone: '9000000002' },
    });
  });

  test('an empty address book offers manual entry', async () => {
    mockedContacts.getAllWithoutPhotos.mockResolvedValueOnce([]);
    const navigation = makeNavigation();
    const screen = await render(<ContactPickerScreen navigation={navigation} route={{} as any} />, {
      withShop: false,
    });
    await settle();
    expect(screen.text()).toContain('No contacts with a mobile number');
    await screen.pressButton('Enter manually');
    expect(navigation.popTo).toHaveBeenCalledWith('AddCustomer', { manual: true });
  });
});
