import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import * as reportsApi from '../src/api/reports';
import type { BalanceReport } from '../src/api/reports';
import { BalanceScreen } from '../src/screens/BalanceScreen';
import { apiError, render } from '../test-utils/render';

jest.mock('../src/api/reports');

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
});

test('shows the real totals, advance line, counts and lists', async () => {
  const { screen } = await renderBalance();
  const text = screen.text();

  expect(text).toContain('Total due to you');
  expect(text).toContain('₹12,030');
  expect(text).toContain('2 customers have dues');
  expect(text).toContain('₹250.50 paid in advance by customers');
  expect(text).toContain('Given this month');
  expect(text).toContain('₹18,400');
  expect(text).toContain('12 entries');
  expect(text).toContain('Received this month');
  expect(text).toContain('₹9,150');
  expect(text).toContain('1 entry');
  expect(text).toContain('WHO OWES THE MOST');
  expect(text).toContain('Meena Kumari');
  expect(text).toContain('RECENT ENTRIES');
  expect(text).toContain('You gave · 14 Oct 2026, 11:43 AM');
  expect(text).toContain('You got · 10 Oct 2026, 10:00 AM');
  expect(text).toContain('Updated just now');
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
