import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { PermissionsAndroid } from 'react-native';

import * as customersApi from '../src/api/customers';
import type { ApiCustomer } from '../src/api/customers';
import * as shopApi from '../src/api/shop';
import * as transactionsApi from '../src/api/transactions';
import type { ApiTransaction } from '../src/api/transactions';
import { AddEntryScreen } from '../src/screens/AddEntryScreen';
import { LedgerScreen } from '../src/screens/LedgerScreen';
import { formatIstDateTime, istDayKey, istDayLabel } from '../src/utils/datetime';
import { uuidV4 } from '../src/utils/id';
import { parseRupeesToPaise, sanitizeRupeeInput } from '../src/utils/money';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/transactions');
jest.mock('../src/api/customers', () => ({
  ...jest.requireActual('../src/api/customers'),
  fetchCustomer: jest.fn(),
  getCachedCustomer: jest.fn(() => undefined),
  remindCustomerCredit: jest.fn(),
}));

const customers = jest.mocked(customersApi);
const transactions = jest.mocked(transactionsApi);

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
    notification: { status: 'email_sent' },
    ref: null,
    type: 'gave',
    ...overrides,
  };
}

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

describe('Ledger: can this customer take udhaar?', () => {
  async function openKhata(credit: ApiCustomer['credit'], balance = 0) {
    customers.fetchCustomer.mockResolvedValue(customer({ balance, credit, hasApp: credit !== null }));
    transactions.fetchTransactions.mockResolvedValue({ balance, items: [], nextCursor: null });
    const navigation = makeNavigation();
    const screen = await render(<LedgerScreen navigation={navigation} route={{ params: { customerId: 'c1' } } as any} />);
    return { navigation, screen };
  }

  test('credit off: says so up front, and You gave explains instead of opening the form', async () => {
    const { navigation, screen } = await openKhata({ available: 0, status: 'off' });
    expect(screen.text()).toContain("Ramesh hasn't turned on Kaapy credit yet. You can't give udhaar, but you can record payments.");
    await screen.pressButton('You gave');
    expect(navigation.navigate).not.toHaveBeenCalled();
    expect(screen.text()).toContain("Ramesh can't take udhaar yet");
    await screen.pressPopupButton('Record a payment');
    expect(navigation.navigate).toHaveBeenCalledWith('AddEntry', { customerId: 'c1', type: 'got' });
  });

  test('Remind sends one reminder, then says it was sent', async () => {
    customers.remindCustomerCredit.mockResolvedValue({ sent: true });
    const { screen } = await openKhata({ available: 0, status: 'off' });
    await screen.pressButton('Remind Ramesh');
    expect(customers.remindCustomerCredit).toHaveBeenCalledWith('c1');
    expect(screen.text()).toContain('Reminder sent to Ramesh.');
    expect(screen.text()).toContain('Reminder sent');
    await screen.pressButton('Reminder sent');
    expect(customers.remindCustomerCredit).toHaveBeenCalledTimes(1);
  });

  test('Remind: already reminded today, or the customer cannot get notifications', async () => {
    customers.remindCustomerCredit.mockRejectedValueOnce(apiError(429, { code: 'reminder_too_soon' }));
    const first = await openKhata({ available: 0, status: 'off' });
    await first.screen.pressButton('Remind Ramesh');
    expect(first.screen.text()).toContain('You already reminded Ramesh today.');
    await first.screen.unmount();

    customers.remindCustomerCredit.mockRejectedValueOnce(apiError(409, { code: 'customer_unreachable' }));
    const second = await openKhata({ available: 0, status: 'off' });
    await second.screen.pressButton('Remind Ramesh');
    expect(second.screen.text()).toContain("Ramesh can't get notifications right now. Ask them in person.");
    // Not counted as sent: the button can be used again.
    expect(second.screen.text()).toContain('Remind Ramesh');
  });

  test('credit off but with an advance: udhaar up to the advance', async () => {
    const { navigation, screen } = await openKhata({ available: 0, status: 'off' }, -30000);
    expect(screen.text()).toContain('You can give udhaar only up to their advance of ₹300.');
    await screen.pressButton('You gave');
    expect(navigation.navigate).toHaveBeenCalledWith('AddEntry', { customerId: 'c1', type: 'gave' });
  });

  test('credit on: how much more they can take', async () => {
    const { navigation, screen } = await openKhata({ available: 240000, status: 'on' });
    expect(screen.text()).toContain('Ramesh can take ₹2,400 more on udhaar.');
    expect(screen.text()).not.toContain('Remind Ramesh');
    await screen.pressButton('You gave');
    expect(navigation.navigate).toHaveBeenCalledWith('AddEntry', { customerId: 'c1', type: 'gave' });
  });

  test('credit used up: You gave explains, with Record a payment', async () => {
    const { navigation, screen } = await openKhata({ available: 0, status: 'on' });
    expect(screen.text()).toContain("Ramesh can't take more udhaar right now.");
    await screen.pressButton('You gave');
    expect(screen.text()).toContain("Ramesh can't take more udhaar now");
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  test('customers without the Kaapy app: nothing changes', async () => {
    const { navigation, screen } = await openKhata(null);
    expect(screen.text()).not.toContain('Kaapy credit');
    expect(screen.text()).not.toContain('more on udhaar');
    await screen.pressButton('You gave');
    expect(navigation.navigate).toHaveBeenCalledWith('AddEntry', { customerId: 'c1', type: 'gave' });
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
    expect(text).toContain('Due ₹4,650');
    expect(text).toContain('You got');
    expect(text).toContain('Advance ₹50');
  });

  test('an entry that reached the customer in the Kaapy app says so', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ hasApp: true }));
    transactions.fetchTransactions.mockResolvedValue({
      balance: 120000,
      items: [entry({ notification: { status: 'app_sent' } })],
      nextCursor: null,
    });
    const screen = await render(
      <LedgerScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1' } } as any} />,
    );
    expect(screen.text()).toContain('Sent to Kaapy app');
  });

  test('tapping an entry with a transaction ID opens its details; older entries without one stay put', async () => {
    customers.fetchCustomer.mockResolvedValue(customer());
    transactions.fetchTransactions.mockResolvedValue({
      balance: 120000,
      items: [entry({ id: 't2', note: 'New', ref: 'KP-AB12-CD34' }), entry({ id: 't1', note: 'Old' })],
      nextCursor: null,
    });
    const navigation = makeNavigation();
    const screen = await render(<LedgerScreen navigation={navigation} route={{ params: { customerId: 'c1' } } as any} />);
    const rows = screen.root.findAll(
      (node) => typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith('You gave ₹1,200'),
    );
    const tappable = rows.filter((node) => typeof node.props.onPress === 'function');
    // Only the entry with an ID is a button (the row and its inner Pressable share the label).
    expect(tappable.length).toBeGreaterThan(0);
    expect(tappable.every((node) => node.props.accessibilityLabel.includes('New'))).toBe(true);
    await ReactTestRenderer.act(async () => {
      tappable[0].props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('TransactionDetails', { fromKhata: true, ref: 'KP-AB12-CD34' });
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
  return { balance: 0, transaction: entry({}) };
}

describe('Add entry', () => {
  async function openAddEntry(type: 'gave' | 'got' = 'gave', email: string | null = 'ramesh@example.com') {
    customers.fetchCustomer.mockResolvedValue(customer({ balance: 465000, email }));
    transactions.fetchTransactions.mockResolvedValue({ balance: 465000, items: [], nextCursor: null });
    const navigation = makeNavigation();
    const screen = await render(
      <AddEntryScreen navigation={navigation} route={{ params: { customerId: 'c1', type } } as any} />,
    );
    return { navigation, screen };
  }

  test('You got for udhaar Kaapy already paid (and the shop withdrew): warns that Kaapy takes it back', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ balance: 10000, hasApp: true }));
    transactions.fetchTransactions.mockResolvedValue({ balance: 10000, items: [], nextCursor: null, receivedFromKaapy: 10000, shopDue: 0 } as any);
    const screen = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type: 'got' } } as any} />,
    );
    expect(screen.text()).toContain("Kaapy already paid you ₹100 of Ramesh's udhaar. If you take cash for it, Kaapy takes ₹100 back from your Kaapy money.");
  });

  test('You got with nothing paid by Kaapy: no warning', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ balance: 10000 }));
    transactions.fetchTransactions.mockResolvedValue({ balance: 10000, items: [], nextCursor: null });
    const screen = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type: 'got' } } as any} />,
    );
    expect(screen.root.findAll((node) => node.props.testID === 'kaapy-paid-warning')).toHaveLength(0);
  });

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

  test('says the customer will get an email; the real text always comes from the server', async () => {
    const { screen } = await openAddEntry();
    await screen.type('Amount in rupees', '500.50');
    expect(screen.text()).toContain('Ramesh will get an email with the amount and the total due.');
    expect(screen.text()).not.toContain('Rs.');
  });

  test('a customer using the Kaapy app is told there, even without an email', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ balance: 465000, email: null, hasApp: true }));
    transactions.fetchTransactions.mockResolvedValue({ balance: 465000, items: [], nextCursor: null });
    const screen = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type: 'gave' } } as any} />,
    );
    expect(screen.text()).toContain('Ramesh will get a notification in the Kaapy app with the amount and the total due.');
    expect(screen.text()).not.toContain('will get an email');
  });

  test('a customer without an email: no promise of a message', async () => {
    const { screen } = await openAddEntry('gave', null);
    expect(screen.text()).not.toContain('will get an email');
  });

  test('sends paise, no date, and one clientRequestId; then goes back and refreshes', async () => {
    transactions.createTransaction.mockResolvedValue({
      balance: 515050,
      transaction: entry({ amount: 50050, id: 'saved-1', notification: { status: 'pending' } }),
    });
    const requestPermission = jest.spyOn(PermissionsAndroid, 'request');
    const requestPermissions = jest.spyOn(PermissionsAndroid, 'requestMultiple');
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
    // Saving asks for no permission: the server emails the customer, the phone sends nothing.
    expect(requestPermission).not.toHaveBeenCalled();
    expect(requestPermissions).not.toHaveBeenCalled();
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

  test("udhaar shows only what the customer can spend; over it, the server's refusal is explained", async () => {
    customers.fetchCustomer.mockResolvedValue(
      customer({ balance: 6000, credit: { available: 4000, status: 'on' }, hasApp: true }),
    );
    transactions.fetchTransactions.mockResolvedValue({ balance: 6000, items: [], nextCursor: null });
    // Another shop used some credit meanwhile: the server's newer number is explained.
    transactions.createTransaction.mockRejectedValue(
      apiError(422, { available: 2000, code: 'credit_limit', message: 'x' }),
    );
    const navigation = makeNavigation();
    const screen = await render(
      <AddEntryScreen navigation={navigation} route={{ params: { customerId: 'c1', type: 'gave' } } as any} />,
    );
    expect(screen.text()).toContain('Ramesh can spend ₹40 on udhaar.');
    await screen.type('Amount in rupees', '50');
    expect(screen.text()).toContain("Ramesh can't take ₹50. Enter ₹40 or less.");
    await screen.type('Amount in rupees', '30');
    await screen.pressButton('Save entry');
    expect(screen.text()).toContain("Ramesh can't take ₹30. Enter ₹20 or less.");
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  test('no credit line for payments, or for customers without the app (no limit)', async () => {
    const { screen } = await openAddEntry('gave');
    expect(screen.text()).not.toContain('Kaapy credit');
    customers.fetchCustomer.mockResolvedValue(customer({ credit: { available: 4000, status: 'on' }, hasApp: true }));
    const got = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type: 'got' } } as any} />,
    );
    expect(got.text()).not.toContain('Kaapy credit');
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

