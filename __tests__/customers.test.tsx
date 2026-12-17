import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import * as customersApi from '../src/api/customers';
import * as khataRequestsApi from '../src/api/khataRequests';
import type { ApiCustomer, CustomerListResponse } from '../src/api/customers';
import * as shopApi from '../src/api/shop';
import { HomeScreen } from '../src/screens/HomeScreen';
import { formatPaise } from '../src/utils/money';
import { toIndianMobile } from '../src/utils/phone';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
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

const api = jest.mocked(customersApi);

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

function listResponse(items: ApiCustomer[], extra: Partial<CustomerListResponse> = {}) {
  return {
    items,
    limit: 30,
    page: 1,
    summary: { customersWithDue: 2, totalCustomers: 3, totalDue: 12000000 },
    total: items.length,
    ...extra,
  };
}

const wait = (ms: number) =>
  ReactTestRenderer.act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
  });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(khataRequestsApi.fetchKhataRequests).mockResolvedValue({ items: [], pendingCount: 0 });
  api.fetchCustomers.mockReset();
  api.fetchCustomer.mockReset();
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

describe('money and phone helpers', () => {
  test.each([
    [0, '₹0'],
    [12000000, '₹1,20,000'],
    [465000, '₹4,650'],
    [12050, '₹120.50'],
    [-500000, '₹5,000'],
    [1234567800, '₹1,23,45,678'],
  ])('formatPaise(%i) = %s', (paise, expected) => {
    expect(formatPaise(paise)).toBe(expected);
  });

  test.each([
    ['+91 98765-43210', '9876543210'],
    ['09876543210', '9876543210'],
    ['919876543210', '9876543210'],
    ['5876543210', null],
    ['+1 9876543210', null],
  ])('toIndianMobile(%s)', (input, expected) => {
    expect(toIndianMobile(input)).toBe(expected);
  });
});

describe('Customers list', () => {
  test('shows the API summary and rows in rupees', async () => {
    api.fetchCustomers.mockResolvedValue(
      listResponse([
        customer({ balance: 12000000, id: 'c1', name: 'Ramesh Kumar' }),
        customer({ balance: 0, id: 'c2', name: 'Anil Verma', phone: '+919000000002' }),
      ]),
    );
    const navigation = makeNavigation();
    const screen = await render(<HomeScreen navigation={navigation} route={{} as any} />);

    const text = screen.text();
    expect(text).toContain('Sharma General Store');
    expect(text).toContain('₹1,20,000');
    expect(text).toContain('2 of 3 customers have dues');
    expect(text).toContain('Settled');

    await screen.press('Ramesh Kumar, ₹1,20,000 due');
    expect(navigation.navigate).toHaveBeenCalledWith('Ledger', { customerId: 'c1' });
  });

  test('debounces the search and filters on the server', async () => {
    api.fetchCustomers.mockResolvedValue(listResponse([customer()]));
    const screen = await render(<HomeScreen navigation={makeNavigation()} route={{} as any} />);
    expect(api.fetchCustomers).toHaveBeenCalledTimes(1);

    await screen.type('Search customers', 'R');
    await screen.type('Search customers', 'Ra');
    await screen.type('Search customers', 'Ram');
    await wait(100);
    expect(api.fetchCustomers).toHaveBeenCalledTimes(1);

    await wait(350);
    expect(api.fetchCustomers).toHaveBeenCalledTimes(2);
    expect(api.fetchCustomers).toHaveBeenLastCalledWith(
      expect.objectContaining({ filter: 'all', page: 1, search: 'Ram' }),
    );

    await screen.press('Show customers with dues');
    expect(api.fetchCustomers).toHaveBeenLastCalledWith(
      expect.objectContaining({ filter: 'due', search: 'Ram' }),
    );
  });

  test('loads the next page at the end of the list', async () => {
    api.fetchCustomers
      .mockResolvedValueOnce(listResponse([customer({ id: 'c1' })], { total: 2 }))
      .mockResolvedValueOnce(
        listResponse([customer({ id: 'c2', name: 'Sunita Devi', phone: '+919000000002' })], {
          page: 2,
          total: 2,
        }),
      );
    const screen = await render(<HomeScreen navigation={makeNavigation()} route={{} as any} />);

    const list = screen.root.findAll((node) => typeof node.props.onEndReached === 'function')[0];
    await ReactTestRenderer.act(async () => {
      list.props.onEndReached();
    });

    expect(api.fetchCustomers).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(screen.text()).toContain('Sunita Devi');
  });

  test('no bottom Add customer bar; a new shop gets Show my QR code in the empty state', async () => {
    api.fetchCustomers.mockResolvedValue(
      listResponse([], { summary: { customersWithDue: 0, totalCustomers: 0, totalDue: 0 } }),
    );
    const navigation = makeNavigation();
    const screen = await render(<HomeScreen navigation={navigation} route={{} as any} />);

    expect(screen.text()).toContain('No customers yet');
    expect(screen.findButton('Add customer')).toBeUndefined();
    await screen.pressButton('Show my QR code');
    expect(navigation.navigate).toHaveBeenLastCalledWith('ShopQr');
  });

  test('with customers: no bottom bar and no QR button in the list', async () => {
    api.fetchCustomers.mockResolvedValue(listResponse([customer()]));
    const screen = await render(<HomeScreen navigation={makeNavigation()} route={{} as any} />);
    expect(screen.findButton('Add customer')).toBeUndefined();
    expect(screen.findButton('Show my QR code')).toBeUndefined();
  });

  test("tapping the shop's name opens its QR code", async () => {
    api.fetchCustomers.mockResolvedValue(listResponse([customer()]));
    const navigation = makeNavigation();
    const screen = await render(<HomeScreen navigation={navigation} route={{} as any} />);
    const row = screen.root.findAll(
      (node) => node.props.accessibilityHint === 'Opens your shop QR code' && typeof node.props.onPress === 'function',
    )[0];
    await ReactTestRenderer.act(async () => row.props.onPress());
    expect(navigation.navigate).toHaveBeenCalledWith('ShopQr');
  });

  test('shows an error with Retry', async () => {
    api.fetchCustomers.mockRejectedValueOnce(apiError(500, {}));
    api.fetchCustomers.mockResolvedValueOnce(listResponse([customer()]));
    const screen = await render(<HomeScreen navigation={makeNavigation()} route={{} as any} />);

    expect(screen.text()).toContain('Something went wrong on our side');
    await screen.pressButton('Try again');
    expect(screen.text()).toContain('Ramesh Kumar');
  });
});

describe('Khata requests on the Customers tab', () => {
  test('a banner shows how many customers are waiting and opens the requests', async () => {
    jest.mocked(khataRequestsApi.fetchKhataRequests).mockResolvedValue({ items: [], pendingCount: 2 });
    api.fetchCustomers.mockResolvedValue(listResponse([customer()]));
    const navigation = makeNavigation();
    const screen = await render(<HomeScreen navigation={navigation} route={{} as any} />);
    expect(screen.text()).toContain('2 customers want a khata');
    await screen.pressButton('2 customers want a khata');
    expect(navigation.navigate).toHaveBeenCalledWith('KhataRequests');
  });

  test('no banner when nobody is waiting', async () => {
    api.fetchCustomers.mockResolvedValue(listResponse([customer()]));
    const screen = await render(<HomeScreen navigation={makeNavigation()} route={{} as any} />);
    expect(screen.text()).not.toContain('want a khata');
  });
});
