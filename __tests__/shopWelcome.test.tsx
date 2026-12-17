import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';

import * as customersApi from '../src/api/customers';
import type { ApiCustomer } from '../src/api/customers';
import * as khataRequestsApi from '../src/api/khataRequests';
import * as shopApi from '../src/api/shop';
import * as transactionsApi from '../src/api/transactions';
import { AddEntryScreen } from '../src/screens/AddEntryScreen';
import { HomeScreen } from '../src/screens/HomeScreen';
import { LedgerScreen } from '../src/screens/LedgerScreen';
import { SettingsScreen } from '../src/screens/SettingsScreen';
import { makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/transactions');
jest.mock('../src/api/khataRequests', () => ({
  ...jest.requireActual('../src/api/khataRequests'),
  fetchKhataRequests: jest.fn(),
}));
jest.mock('../src/api/customers', () => ({
  ...jest.requireActual('../src/api/customers'),
  fetchCustomer: jest.fn(),
  fetchCustomers: jest.fn(),
  getCachedCustomer: jest.fn(() => undefined),
}));

jest.setTimeout(30000);

const customers = jest.mocked(customersApi);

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

function customerList(total: number) {
  customers.fetchCustomers.mockResolvedValue({
    items: total ? [customer()] : [],
    limit: 30,
    page: 1,
    summary: { customersWithDue: 0, totalCustomers: total, totalDue: 0 },
    total,
  });
}

const renderHome = () => render(<HomeScreen navigation={makeNavigation()} route={{} as any} />);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.mocked(khataRequestsApi.fetchKhataRequests).mockResolvedValue({ items: [], pendingCount: 0 });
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

describe('welcome slides', () => {
  test('a new shop sees them once: Next, Next, Start', async () => {
    customerList(0);
    const screen = await renderHome();
    expect(screen.text()).toContain('Your khata on the phone');
    expect(screen.text()).toContain('Customers join with your QR code');
    await screen.pressButton('Next');
    await screen.pressButton('Next');
    await screen.pressButton('Start');
    expect(screen.text()).not.toContain('Your khata on the phone');
    await screen.unmount();

    const again = await renderHome();
    expect(again.text()).not.toContain('Your khata on the phone');
  });

  test('Skip closes them for good', async () => {
    customerList(0);
    const screen = await renderHome();
    await screen.pressButton('Skip');
    expect(screen.text()).not.toContain('Your khata on the phone');
    expect(await AsyncStorage.getItem('kaapy.welcome.shop-1.seen')).toBe('1');
  });

  test('a shop that already has customers never sees them', async () => {
    customerList(3);
    const screen = await renderHome();
    expect(screen.text()).not.toContain('Your khata on the phone');
    expect(await AsyncStorage.getItem('kaapy.welcome.shop-1.seen')).toBe('1');
  });

  test('Settings can show them again', async () => {
    const screen = await render(<SettingsScreen navigation={makeNavigation()} route={{} as any} />);
    expect(screen.text()).not.toContain('Your khata on the phone');
    await screen.pressButton('Show the welcome again');
    expect(screen.text()).toContain('Kaapy pays you for udhaar');
    await screen.pressButton('Skip');
    expect(screen.text()).not.toContain('Kaapy pays you for udhaar');
  });
});

describe('first-time help', () => {
  async function openKhata() {
    customers.fetchCustomer.mockResolvedValue(customer());
    jest.mocked(transactionsApi.fetchTransactions).mockResolvedValue({ balance: 0, items: [], nextCursor: null });
    return render(<LedgerScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1' } } as any} />);
  }

  test('the first khata explains You gave and You got, until Got it', async () => {
    const screen = await openKhata();
    expect(screen.text()).toContain('when the customer takes goods on udhaar.');
    expect(screen.text()).toContain('when they pay you.');
    await screen.pressButton('Got it');
    expect(screen.text()).not.toContain('when they pay you.');
    await screen.unmount();

    const again = await openKhata();
    expect(again.text()).not.toContain('when they pay you.');
  });

  test.each([
    ['gave', 'This adds to what Ramesh owes you.'],
    ['got', 'This lowers what Ramesh owes you.'],
  ])('the %s form says what saving does', async (type, line) => {
    customers.fetchCustomer.mockResolvedValue(customer());
    const screen = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type } } as any} />,
    );
    expect(screen.text()).toContain(line);
  });
});
