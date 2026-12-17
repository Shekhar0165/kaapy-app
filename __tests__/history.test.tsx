import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import * as historyApi from '../src/api/history';
import type { ShopHistory } from '../src/api/history';
import * as customerApi from '../src/customer/api';
import type { CustomerHistory } from '../src/customer/api';
import { emitCustomersChanged } from '../src/api/customerEvents';
import { CustomerHistoryScreen, HistoryScreen } from '../src/screens/HistoryScreen';
import { palette } from '../src/theme/theme';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/history');
jest.mock('../src/customer/api', () => ({
  ...jest.requireActual('../src/customer/api'),
  fetchCustomerHistory: jest.fn(),
  fetchKhatas: jest.fn(),
  restoreCustomerSession: jest.fn(() => Promise.resolve(false)),
}));

jest.setTimeout(30000);

const shopFetch = jest.mocked(historyApi.fetchShopHistory);
const customerFetch = jest.mocked(customerApi.fetchCustomerHistory);
const fetchKhatas = jest.mocked(customerApi.fetchKhatas);

// 1 Dec 2026, 12:00 PM and 10:30 AM India time.
const NOON = '2026-12-01T06:30:00.000Z';
const MORNING = '2026-12-01T05:00:00.000Z';

const shopPage: ShopHistory = {
  items: [
    { amount: 120000, at: NOON, customerId: 'c1', customerName: 'Ramesh Kumar', id: 'e1', note: 'Ration', ref: 'KP-AB12-CD34', source: 'entry', type: 'gave' },
    { amount: 30000, at: NOON, customerId: 'c2', customerName: 'Sunita Devi', id: 'e2', note: null, ref: null, source: 'entry', type: 'got' },
    { amount: 3200, at: NOON, customerId: 'c3', customerName: 'Meena Kumari', id: 'e3', note: null, ref: 'KP-EF56-GH78', source: 'entry', type: 'interest' },
    {
      accountNumberLast4: '1234',
      amount: 50000,
      at: MORNING,
      bankName: 'HDFC Bank',
      id: 'w1',
      netAmount: 49500,
      ref: 'WD-JK90-LM12',
      source: 'withdrawal',
      status: 'pending',
    },
    {
      amount: 445500,
      at: MORNING,
      customerId: 'c4',
      customerName: 'Amit Store',
      id: 'co1',
      netAmount: 440000,
      ref: null,
      source: 'cash_out',
      status: 'paid',
    },
  ],
  nextCursor: null,
  totals: { gave: 900000, got: 250000 },
};

const customerPage: CustomerHistory = {
  items: [
    { amount: 30000, at: NOON, id: 'e1', note: 'Vegetables', ref: null, shopId: 's1', shopName: 'Sharma General Store', source: 'entry', type: 'gave' },
    {
      allocation: { kaapyDebt: 5000, shops: [{ amount: 10000, shopName: 'Sharma Store' }], wallet: 20000 },
      amount: 35000,
      at: MORNING,
      id: 'p1',
      ref: 'KP-PY34-NP56',
      source: 'payment',
    },
  ],
  nextCursor: null,
  totals: { paid: 35000, took: 30000 },
};

beforeEach(() => {
  shopFetch.mockReset();
  customerFetch.mockReset();
  fetchKhatas.mockReset();
});

function rowLabelled(screen: Awaited<ReturnType<typeof render>>, start: string) {
  return screen.root.findAll(
    (node) => typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith(start),
  )[0];
}

function amountColor(screen: Awaited<ReturnType<typeof render>>, amount: string) {
  const [node] = screen.root.findAll(
    (item) => String(item.type) === 'Text' && [item.props.children].flat().join('') === amount,
  );
  return [node.props.style].flat(Infinity).reduce((color, style) => style?.color ?? color, undefined);
}

async function renderShop(navigation = makeNavigation()) {
  const screen = await render(<HistoryScreen navigation={navigation} route={{ key: 'History', name: 'History' } as any} />);
  return { navigation, screen };
}

async function renderCustomer(navigation = makeNavigation()) {
  const screen = await render(
    <CustomerHistoryScreen navigation={navigation} route={{ key: 'History', name: 'History' } as any} />,
    { withShop: false },
  );
  return { navigation, screen };
}

describe('shop history', () => {
  test('rows for each source, totals and colours', async () => {
    shopFetch.mockResolvedValue(shopPage);
    const { screen } = await renderShop();
    expect(shopFetch).toHaveBeenCalledWith({ cursor: null, filter: 'all' });
    const text = screen.text();
    expect(text).not.toContain('Preview');
    expect(text).toContain('₹9,000');
    expect(text).toContain('₹2,500');
    expect(text).toContain('1 Dec 2026');
    // The totals are all-time, and say so.
    expect(text).toContain('All time');
    // Line 1 the name, line 2 what happened (never cut short) then the time and note.
    expect(text).toContain('Ramesh Kumar\nYou gave\n· 12:00 PM · Ration');
    expect(text).toContain('Sunita Devi\nYou got\n· 12:00 PM');
    expect(text).toContain('Meena Kumari\nInterest (2% this month)');
    expect(text).toContain('Withdrawal to HDFC Bank •••• 1234\nPending\n· You get ₹495 · 10:30 AM');
    expect(text).toContain('Kaapy paid · Amit Store\nPaid\n· You get ₹4,400 · 10:30 AM');
    // The entry type (after the filter chip of the same name) has no line limit, and the entry's colour.
    const kindNode = (kind: string) =>
      screen.root.findAll((node) => String(node.type) === 'Text' && node.props.children === kind).pop()!;
    const colorOf = (node: ReturnType<typeof kindNode>) =>
      [node.props.style].flat(Infinity).reduce((color, style) => style?.color ?? color, undefined);
    expect(kindNode('You gave').props.numberOfLines).toBeUndefined();
    expect(colorOf(kindNode('You gave'))).toBe(palette.due);
    expect(colorOf(kindNode('You got'))).toBe(palette.teal);
    expect(amountColor(screen, '₹1,200')).toBe(palette.due);
    expect(amountColor(screen, '₹300')).toBe(palette.teal);
    expect(amountColor(screen, '₹32')).toBe(palette.due);
    expect(amountColor(screen, '₹4,455')).toBe(palette.teal);
  });

  test('changing the filter refetches from the start', async () => {
    shopFetch.mockResolvedValueOnce(shopPage).mockResolvedValueOnce({
      ...shopPage,
      items: shopPage.items.filter((item) => item.source !== 'entry'),
    });
    const { screen } = await renderShop();
    await screen.pressButton('Withdrawals');
    expect(shopFetch).toHaveBeenLastCalledWith({ cursor: null, filter: 'payouts' });
    expect(screen.text()).not.toContain('Ramesh Kumar');
    expect(screen.text()).toContain('Kaapy paid · Amit Store');
  });

  test('loads more with nextCursor at the end of the list', async () => {
    shopFetch.mockResolvedValueOnce({ ...shopPage, items: shopPage.items.slice(0, 1), nextCursor: 'next-1' });
    shopFetch.mockResolvedValueOnce({ ...shopPage, items: shopPage.items.slice(1, 2), nextCursor: null });
    const { screen } = await renderShop();
    expect(screen.text()).not.toContain('Sunita Devi');
    const [list] = screen.root.findAll((node) => typeof node.props.onEndReached === 'function');
    await ReactTestRenderer.act(async () => {
      list.props.onEndReached();
    });
    expect(shopFetch).toHaveBeenLastCalledWith({ cursor: 'next-1', filter: 'all' });
    expect(screen.text()).toContain('Ramesh Kumar');
    expect(screen.text()).toContain('Sunita Devi');
    // No more pages: reaching the end again fetches nothing.
    const [again] = screen.root.findAll((node) => typeof node.props.onEndReached === 'function');
    await ReactTestRenderer.act(async () => {
      again.props.onEndReached();
    });
    expect(shopFetch).toHaveBeenCalledTimes(2);
  });

  test('empty state per filter', async () => {
    shopFetch.mockResolvedValue({ items: [], nextCursor: null, totals: { gave: 0, got: 0 } });
    const { screen } = await renderShop();
    expect(screen.text()).toContain('Nothing here yet.');
    await screen.pressButton('Withdrawals');
    expect(screen.text()).toContain('No withdrawals or Kaapy payments yet.');
  });

  test('an error, then Try again', async () => {
    shopFetch.mockRejectedValueOnce(apiError(500, {})).mockResolvedValueOnce(shopPage);
    const { screen } = await renderShop();
    expect(screen.text()).toContain('Try again');
    expect(screen.text()).not.toContain('Ramesh Kumar');
    await screen.pressButton('Try again');
    expect(screen.text()).toContain('Ramesh Kumar');
    expect(shopFetch).toHaveBeenCalledTimes(2);
  });

  test('tapping a row with a transaction ID opens its details', async () => {
    shopFetch.mockResolvedValue(shopPage);
    const { navigation, screen } = await renderShop();
    await ReactTestRenderer.act(async () => {
      rowLabelled(screen, 'Ramesh Kumar. You gave').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenLastCalledWith('TransactionDetails', { ref: 'KP-AB12-CD34' });
    await ReactTestRenderer.act(async () => {
      rowLabelled(screen, 'Withdrawal to').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenLastCalledWith('TransactionDetails', { ref: 'WD-JK90-LM12' });
  });

  test("without a transaction ID an entry opens that customer's ledger; a payout is not tappable", async () => {
    shopFetch.mockResolvedValue(shopPage);
    const { navigation, screen } = await renderShop();
    expect(rowLabelled(screen, 'Kaapy paid · Amit Store').props.onPress).toBeUndefined();
    await ReactTestRenderer.act(async () => {
      rowLabelled(screen, 'Sunita Devi. You got').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('Customers', {
      initial: false,
      params: { customerId: 'c2' },
      screen: 'Ledger',
    });
  });

  test('reloads when customers change', async () => {
    shopFetch.mockResolvedValue(shopPage);
    await renderShop();
    expect(shopFetch).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => {
      emitCustomersChanged();
    });
    expect(shopFetch).toHaveBeenCalledTimes(2);
  });
});

describe('customer history', () => {
  test('entries and the online payment split', async () => {
    customerFetch.mockResolvedValue(customerPage);
    const { screen } = await renderCustomer();
    const text = screen.text();
    expect(text).toContain('Sharma General Store\nYou took\n· 12:00 PM · Vegetables');
    expect(text).toContain('You paid online');
    expect(text).toContain('Kaapy ₹50 · Sharma Store ₹100 · Wallet ₹200');
    expect(amountColor(screen, '₹300')).toBe(palette.due);
    expect(amountColor(screen, '₹350')).toBe(palette.teal);
  });

  test('filters refetch, with their own empty state', async () => {
    customerFetch.mockResolvedValueOnce(customerPage).mockResolvedValueOnce({ ...customerPage, items: [] });
    const { screen } = await renderCustomer();
    await screen.pressButton('Interest');
    expect(customerFetch).toHaveBeenLastCalledWith({ cursor: null, filter: 'interest' });
    expect(screen.text()).toContain('No interest yet.');
  });

  test('tapping an entry without a transaction ID opens that khata; a payment with one opens its details', async () => {
    customerFetch.mockResolvedValue(customerPage);
    fetchKhatas.mockResolvedValue({
      credit: { available: 0, limit: 10000, status: 'on', used: 0 },
      items: [
        { balance: 30000, id: 'k1', lastEntryAt: NOON, nameAtShop: 'Ravi', shopCity: null, shopId: 's1', shopName: 'Sharma General Store' },
      ],
      needsPhone: false,
      totalAdvance: 0,
      totalDue: 30000,
    });
    const { navigation, screen } = await renderCustomer();
    // No transaction ID: the khata, as before.
    await ReactTestRenderer.act(async () => {
      await rowLabelled(screen, 'Sharma General Store. You took').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('CustomerKhata', { khataId: 'k1' });
    // With one: its details.
    await ReactTestRenderer.act(async () => {
      rowLabelled(screen, 'You paid online').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenLastCalledWith('TransactionDetails', { ref: 'KP-PY34-NP56' });
  });
});
