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
    { amount: 120000, at: NOON, customerId: 'c1', customerName: 'Ramesh Kumar', id: 'e1', note: 'Ration', source: 'entry', type: 'gave' },
    { amount: 30000, at: NOON, customerId: 'c2', customerName: 'Sunita Devi', id: 'e2', note: null, source: 'entry', type: 'got' },
    { amount: 3200, at: NOON, customerId: 'c3', customerName: 'Meena Kumari', id: 'e3', note: null, source: 'entry', type: 'interest' },
    {
      accountNumberLast4: '1234',
      amount: 50000,
      at: MORNING,
      bankName: 'HDFC Bank',
      id: 'w1',
      netAmount: 49500,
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
      source: 'cash_out',
      status: 'paid',
    },
  ],
  nextCursor: null,
  totals: { gave: 900000, got: 250000 },
};

const customerPage: CustomerHistory = {
  items: [
    { amount: 30000, at: NOON, id: 'e1', note: 'Vegetables', shopId: 's1', shopName: 'Sharma General Store', source: 'entry', type: 'gave' },
    {
      allocation: { kaapyDebt: 5000, shops: [{ amount: 10000, shopName: 'Sharma Store' }], wallet: 20000 },
      amount: 35000,
      at: MORNING,
      id: 'p1',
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
    expect(text).toContain('Ramesh Kumar · You gave');
    expect(text).toContain('Ration · 12:00 PM');
    expect(text).toContain('Sunita Devi · You got');
    expect(text).toContain('Meena Kumari · Interest (2% this month)');
    expect(text).toContain('Withdrawal to HDFC Bank •••• 1234');
    expect(text).toContain('Pending · You get ₹495 · 10:30 AM');
    expect(text).toContain('Cash out · Amit Store');
    expect(text).toContain('Paid · You get ₹4,400 · 10:30 AM');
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
    await screen.pressButton('Payouts');
    expect(shopFetch).toHaveBeenLastCalledWith({ cursor: null, filter: 'payouts' });
    expect(screen.text()).not.toContain('Ramesh Kumar · You gave');
    expect(screen.text()).toContain('Cash out · Amit Store');
  });

  test('loads more with nextCursor at the end of the list', async () => {
    shopFetch.mockResolvedValueOnce({ ...shopPage, items: shopPage.items.slice(0, 1), nextCursor: 'next-1' });
    shopFetch.mockResolvedValueOnce({ ...shopPage, items: shopPage.items.slice(1, 2), nextCursor: null });
    const { screen } = await renderShop();
    expect(screen.text()).not.toContain('Sunita Devi · You got');
    const [list] = screen.root.findAll((node) => typeof node.props.onEndReached === 'function');
    await ReactTestRenderer.act(async () => {
      list.props.onEndReached();
    });
    expect(shopFetch).toHaveBeenLastCalledWith({ cursor: 'next-1', filter: 'all' });
    expect(screen.text()).toContain('Ramesh Kumar · You gave');
    expect(screen.text()).toContain('Sunita Devi · You got');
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
    await screen.pressButton('Payouts');
    expect(screen.text()).toContain('No withdrawals or cash-outs yet.');
  });

  test('an error, then Try again', async () => {
    shopFetch.mockRejectedValueOnce(apiError(500, {})).mockResolvedValueOnce(shopPage);
    const { screen } = await renderShop();
    expect(screen.text()).toContain('Try again');
    expect(screen.text()).not.toContain('Ramesh Kumar');
    await screen.pressButton('Try again');
    expect(screen.text()).toContain('Ramesh Kumar · You gave');
    expect(shopFetch).toHaveBeenCalledTimes(2);
  });

  test("tapping an entry opens that customer's ledger; payouts are not tappable", async () => {
    shopFetch.mockResolvedValue(shopPage);
    const { navigation, screen } = await renderShop();
    expect(rowLabelled(screen, 'Withdrawal to').props.onPress).toBeUndefined();
    await ReactTestRenderer.act(async () => {
      rowLabelled(screen, 'Sunita Devi · You got').props.onPress();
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
    expect(text).toContain('Sharma General Store · You took');
    expect(text).toContain('Vegetables · 12:00 PM');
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

  test('tapping an entry opens that khata', async () => {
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
    expect(rowLabelled(screen, 'You paid online').props.onPress).toBeUndefined();
    await ReactTestRenderer.act(async () => {
      await rowLabelled(screen, 'Sharma General Store · You took').props.onPress();
    });
    expect(navigation.navigate).toHaveBeenCalledWith('CustomerKhata', { khataId: 'k1' });
  });
});
