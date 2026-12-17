import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import * as kycApi from '../src/api/kyc';
import type { KycView } from '../src/api/kyc';
import * as reportsApi from '../src/api/reports';
import * as withdrawalsApi from '../src/api/withdrawals';
import type { BalanceReport } from '../src/api/reports';
import { BalanceScreen } from '../src/screens/BalanceScreen';
import { palette } from '../src/theme/theme';
import { apiError, render } from '../test-utils/render';

jest.mock('../src/api/reports');
jest.mock('../src/api/kyc');
jest.mock('../src/api/withdrawals', () => ({
  ...jest.requireActual('../src/api/withdrawals'),
  fetchBank: jest.fn(),
  fetchWithdrawals: jest.fn(),
}));

const fetchReport = jest.mocked(reportsApi.fetchBalanceReport);

jest.setTimeout(30000);

function report(overrides: Partial<BalanceReport> = {}): BalanceReport {
  return {
    customersWithDue: 2,
    generatedAt: new Date().toISOString(),
    given: 1840000,
    givenCount: 12,
    period: 'month',
    periodEnd: new Date().toISOString(),
    periodStart: '2026-09-30T18:30:00.000Z',
    received: 915000,
    receivedCount: 1,
    recent: [
      {
        amount: 120000,
        createdAt: '2026-10-14T06:13:00.000Z',
        customerId: 'c1',
        customerName: 'Ramesh Kumar',
        id: 't1',
        type: 'gave',
      },
      {
        amount: 40000,
        createdAt: '2026-10-10T04:30:00.000Z',
        customerId: 'c2',
        customerName: 'Sunita Devi',
        id: 't2',
        type: 'got',
      },
    ],
    topDebtors: [
      { balance: 500000, customerId: 'c3', name: 'Meena Kumari' },
      { balance: 465000, customerId: 'c1', name: 'Ramesh Kumar' },
      { balance: 120000, customerId: 'c2', name: 'Sunita Devi' },
    ],
    totalAdvance: 25050,
    totalCustomers: 6,
    totalDue: 1203000,
    ...overrides,
  };
}

function makeNavigation() {
  const listeners: Record<string, (() => void)[]> = {};
  return {
    addListener: jest.fn((event: string, callback: () => void) => {
      (listeners[event] ??= []).push(callback);
      return () => {
        listeners[event] = listeners[event].filter((item) => item !== callback);
      };
    }),
    emit: (event: string) => listeners[event]?.forEach((callback) => callback()),
    navigate: jest.fn(),
  } as any;
}

async function renderBalance(navigation = makeNavigation()) {
  const screen = await render(<BalanceScreen navigation={navigation} route={{} as any} />, {
    withShop: false,
  });
  return { navigation, screen };
}

beforeEach(() => {
  jest.clearAllMocks();
  fetchReport.mockReset();
  fetchReport.mockResolvedValue(report());
  // Kaapy money can't load in these: its card stays hidden.
  jest.mocked(withdrawalsApi.fetchWithdrawals).mockRejectedValue(new Error('offline'));
  jest.mocked(withdrawalsApi.fetchBank).mockRejectedValue(new Error('offline'));
  jest.mocked(kycApi.fetchShopKyc).mockRejectedValue(new Error('offline'));
});

test('shows the real totals, advance line, counts and lists', async () => {
  const { screen } = await renderBalance();
  const text = screen.text();

  expect(text).toContain('Customers owe you');
  expect(text).toContain('₹12,030');
  expect(text).toContain('2 customers have dues');
  expect(text).toContain('₹250.50 paid in advance by customers');
  expect(text).toContain('Given this month');
  expect(text).toContain('₹18,400');
  expect(text).toContain('12 entries');
  expect(text).toContain('Received this month');
  expect(text).toContain('₹9,150');
  expect(text).toContain('1 entry');
  expect(text).toContain('Who owes the most');
  expect(text).toContain('Meena Kumari');
  expect(text).toContain('Recent entries');
  expect(text).toContain('You gave · 14 Oct 2026, 11:43 AM');
  expect(text).toContain('You got · 10 Oct 2026, 10:00 AM');
  expect(text).toContain('Updated just now');
});

test('what customers owe is orange; the period chips sit right above the cards they change', async () => {
  const { screen } = await renderBalance();
  const [amount] = screen.root.findAll(
    (node) => String(node.type) === 'Text' && [node.props.children].flat().join('') === '₹12,030',
  );
  const color = [amount.props.style].flat(Infinity).reduce((found, style) => style?.color ?? found, undefined);
  expect(color).toBe(palette.dueDeep);

  const text = screen.text();
  expect(text.indexOf('Customers owe you')).toBeLessThan(text.indexOf('This month'));
  expect(text.indexOf('This month')).toBeLessThan(text.indexOf('Given this month'));
});

test('hides the advance line when there is no advance', async () => {
  fetchReport.mockResolvedValue(report({ totalAdvance: 0 }));
  const { screen } = await renderBalance();
  expect(screen.text()).not.toContain('paid in advance');
});

test('bars are relative to the largest balance (first is 100%)', async () => {
  const { screen } = await renderBalance();
  const widths = screen.root
    .findAll((node) => typeof node.props.style === 'object' && String(node.type) === 'View')
    .map((node) => [node.props.style].flat(Infinity).find((style) => typeof style?.width === 'string')?.width)
    .filter(Boolean);
  expect(widths).toEqual(['100%', '93%', '24%']);
});

test('period chips change only the Given/Received cards and are remembered', async () => {
  const { screen } = await renderBalance();
  expect(fetchReport).toHaveBeenLastCalledWith('month');

  fetchReport.mockResolvedValue(report({ given: 100, givenCount: 1, period: 'today' }));
  await screen.press('Show today');
  expect(fetchReport).toHaveBeenLastCalledWith('today');
  expect(screen.text()).toContain('Given today');
  expect(screen.text()).toContain('Received today');

  fetchReport.mockResolvedValue(report({ period: 'all' }));
  await screen.press('Show all time');
  expect(screen.text()).toContain('Given so far');

  // Opening Balance again while the app is still running keeps "All time".
  await renderBalance();
  expect(fetchReport).toHaveBeenLastCalledWith('all');
  await screen.press('Show this month');
});

test("tapping a debtor or a recent entry opens that customer's ledger", async () => {
  const { navigation, screen } = await renderBalance();
  await screen.press('Meena Kumari owes ₹5,000');
  expect(navigation.navigate).toHaveBeenLastCalledWith('Customers', {
    initial: false,
    params: { customerId: 'c3' },
    screen: 'Ledger',
  });

  await screen.press('Sunita Devi, You got ₹400, 10 Oct 2026, 10:00 AM');
  expect(navigation.navigate).toHaveBeenLastCalledWith('Customers', {
    initial: false,
    params: { customerId: 'c2' },
    screen: 'Ledger',
  });
});

test('empty shop shows the empty states', async () => {
  fetchReport.mockResolvedValue(
    report({
      customersWithDue: 0,
      given: 0,
      givenCount: 0,
      received: 0,
      receivedCount: 0,
      recent: [],
      topDebtors: [],
      totalAdvance: 0,
      totalCustomers: 0,
      totalDue: 0,
    }),
  );
  const { screen } = await renderBalance();
  expect(screen.text()).toContain('₹0');
  expect(screen.text()).toContain('No customers have dues');
  expect(screen.text()).toContain('No dues right now');
  expect(screen.text()).toContain('No entries yet');
  expect(screen.text()).toContain('0 entries');
});

test('quiet error with Retry', async () => {
  fetchReport.mockRejectedValueOnce(apiError(500, {}));
  const { screen } = await renderBalance();
  expect(screen.text()).toContain('Something went wrong on our side');
  await screen.pressButton('Try again');
  expect(screen.text()).toContain('₹12,030');
});

test('reloads when the tab comes back into focus (not on the first focus)', async () => {
  const navigation = makeNavigation();
  await renderBalance(navigation);
  expect(fetchReport).toHaveBeenCalledTimes(1);

  await ReactTestRenderer.act(async () => {
    navigation.emit('focus');
  });
  expect(fetchReport).toHaveBeenCalledTimes(1);

  fetchReport.mockResolvedValue(report({ totalDue: 1300000 }));
  await ReactTestRenderer.act(async () => {
    navigation.emit('focus');
  });
  expect(fetchReport).toHaveBeenCalledTimes(2);
});

test('large amounts shrink to fit instead of overflowing', async () => {
  fetchReport.mockResolvedValue(report({ given: 99999999999, totalDue: 99999999999 }));
  const { screen } = await renderBalance();
  const amounts = screen.root.findAll(
    (node) => node.props.adjustsFontSizeToFit === true && node.props.numberOfLines === 1,
  );
  expect(amounts.length).toBeGreaterThanOrEqual(3);
  expect(screen.text()).toContain('₹99,99,99,999.99');
});

describe('Your money with Kaapy', () => {
  const kyc = (status: KycView['status']): KycView => ({
    aadhaarLast4: null,
    available: true,
    decidedAt: null,
    nameOnCard: null,
    rejectCode: null,
    rejectReason: null,
    required: true,
    status,
    submittedAt: null,
  });
  const bank = {
    accountNumberLast4: '1234',
    accountType: 'savings' as const,
    bankName: 'State Bank of India',
    branch: 'MG Road',
    city: 'Pune',
    holderName: 'Rakesh Sharma',
    ifsc: 'SBIN0001234',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  function money({ kycStatus = 'verified' as KycView['status'], hasBank = true } = {}) {
    jest.mocked(withdrawalsApi.fetchWithdrawals).mockResolvedValue({
      available: 49900,
      balance: 50000,
      feesOwed: 100,
      items: [],
      pendingTotal: 0,
    });
    jest.mocked(withdrawalsApi.fetchBank).mockResolvedValue(hasBank ? bank : null);
    jest.mocked(kycApi.fetchShopKyc).mockResolvedValue(kyc(kycStatus));
  }

  test('ready to get paid: the amount and Withdraw', async () => {
    money();
    const { navigation, screen } = await renderBalance();
    expect(screen.text()).toContain('Your money with Kaapy');
    expect(screen.text()).toContain('₹499');
    expect(screen.text()).toContain('Kaapy sends this to your bank account.');
    expect(screen.text()).not.toContain('To get this money in your bank:');
    await screen.pressButton('Withdraw');
    expect(navigation.navigate).toHaveBeenCalledWith('Withdraw');
  });

  test('KYC not done: the steps, with Complete KYC first', async () => {
    money({ hasBank: false, kycStatus: 'none' });
    const { navigation, screen } = await renderBalance();
    const text = screen.text();
    expect(text).toContain('To get this money in your bank:');
    expect(text).toContain('KYC');
    expect(text).toContain('Bank account');
    expect(screen.findButton('Withdraw')).toBeUndefined();
    await screen.pressButton('Complete KYC');
    expect(navigation.navigate).toHaveBeenCalledWith('Kyc');
  });

  test('KYC under review: says so, with Check status', async () => {
    money({ hasBank: false, kycStatus: 'pending_review' });
    const { screen } = await renderBalance();
    expect(screen.text()).toContain('Your KYC is being checked.');
    expect(screen.findButton('Check status')).toBeTruthy();
  });

  test('KYC done, no bank account: Add bank account next', async () => {
    money({ hasBank: false });
    const { navigation, screen } = await renderBalance();
    await screen.pressButton('Add bank account');
    expect(navigation.navigate).toHaveBeenCalledWith('BankAccount');
  });

  test('owing Kaapy: the ? explains why, and Withdraw has nothing', async () => {
    money();
    jest.mocked(withdrawalsApi.fetchWithdrawals).mockResolvedValue({ available: 0, balance: -7900, feesOwed: 0, items: [], pendingTotal: 0 });
    const { screen } = await renderBalance();
    expect(screen.text()).toContain('You owe Kaapy ₹79.');
    const withKaapy = screen.root.findAll(
      (node) => node.props.accessibilityLabel === 'What is this?' && typeof node.props.onPress === 'function',
    )[1];
    await ReactTestRenderer.act(async () => withKaapy.props.onPress());
    expect(screen.text()).toContain('Right now you owe Kaapy ₹79: you took cash for udhaar Kaapy had already paid you');
  });

  test('the ? buttons explain each kind of money', async () => {
    money();
    const { screen } = await renderBalance();
    const [owe, withKaapy] = screen.root.findAll(
      (node) => node.props.accessibilityLabel === 'What is this?' && typeof node.props.onPress === 'function',
    );
    await ReactTestRenderer.act(async () => owe.props.onPress());
    expect(screen.text()).toContain('It goes down when you record a payment with You got.');
    await screen.pressPopupButton('OK');
    await ReactTestRenderer.act(async () => withKaapy.props.onPress());
    expect(screen.text()).toContain('Kaapy pays you that money here right away.');
  });
});
