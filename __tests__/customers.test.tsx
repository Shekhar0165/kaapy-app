import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Linking } from 'react-native';

import * as customersApi from '../src/api/customers';
import type { ApiCustomer, CustomerListResponse } from '../src/api/customers';
import * as shopApi from '../src/api/shop';
import * as contactsService from '../src/services/contacts';
import { AddCustomerScreen } from '../src/screens/AddCustomerScreen';
import { HomeScreen } from '../src/screens/HomeScreen';
import { formatPaise } from '../src/utils/money';
import { toIndianMobile } from '../src/utils/phone';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/customers', () => ({
  ...jest.requireActual('../src/api/customers'),
  createCustomer: jest.fn(),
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
  api.fetchCustomers.mockReset();
  api.fetchCustomer.mockReset();
  api.createCustomer.mockReset();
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

  test('shows the empty state with an Add customer button', async () => {
    api.fetchCustomers.mockResolvedValue(
      listResponse([], { summary: { customersWithDue: 0, totalCustomers: 0, totalDue: 0 } }),
    );
    const navigation = makeNavigation();
    const screen = await render(<HomeScreen navigation={navigation} route={{} as any} />);

    expect(screen.text()).toContain('No customers yet');
    await screen.pressButton('Add customer');
    expect(navigation.navigate).toHaveBeenCalledWith('AddCustomer');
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

describe('Add customer', () => {
  async function openManualForm() {
    const navigation = makeNavigation();
    const screen = await render(
      <AddCustomerScreen navigation={navigation} route={{ params: undefined } as any} />,
    );
    await screen.press('Enter manually');
    return { navigation, screen };
  }

  test('shows the two options and the SMS note', async () => {
    const screen = await render(
      <AddCustomerScreen navigation={makeNavigation()} route={{ params: undefined } as any} />,
    );
    const text = screen.text();
    expect(text).toContain('Choose from contacts');
    expect(text).toContain('Enter manually');
    expect(text).toContain('This customer will get an SMS every time you add an entry');
  });

  test('save stays disabled until name and mobile are valid', async () => {
    const { screen } = await openManualForm();
    const disabled = () => screen.findButton('Save customer').props.accessibilityState?.disabled;

    expect(disabled()).toBe(true);
    await screen.type('Customer name', 'Ramesh Kumar');
    await screen.type('Mobile number', '5876543210');
    expect(disabled()).toBe(true);
    await screen.type('Mobile number', '9876543210');
    expect(disabled()).toBe(false);
  });

  test('shows errors under the fields after leaving them', async () => {
    const { screen } = await openManualForm();
    await screen.type('Customer name', 'R');
    const nameInput = screen.root.findAll(
      (node) => node.props.accessibilityLabel === 'Customer name' && typeof node.props.onBlur === 'function',
    )[0];
    await ReactTestRenderer.act(async () => {
      nameInput.props.onBlur({});
    });
    expect(screen.text()).toContain('Name must be at least 2 characters.');
  });

  test('accepts a pasted +91 number', async () => {
    const { screen } = await openManualForm();
    await screen.type('Mobile number', '+91 98765-43210');
    expect(screen.input('Mobile number').props.value).toBe('9876543210');
  });

  test('saves once, refreshes lists and opens the new ledger', async () => {
    api.createCustomer.mockResolvedValue(customer({ id: 'new-id' }));
    const { navigation, screen } = await openManualForm();
    await screen.type('Customer name', '  Ramesh Kumar ');
    await screen.type('Mobile number', '9876543210');

    const save = screen.findButton('Save customer');
    await ReactTestRenderer.act(async () => {
      save.props.onPress();
      save.props.onPress();
    });

    expect(api.createCustomer).toHaveBeenCalledTimes(1);
    expect(api.createCustomer).toHaveBeenCalledWith({
      name: 'Ramesh Kumar',
      phone: '9876543210',
      source: 'manual',
    });
    expect(navigation.replace).toHaveBeenCalledWith('Ledger', { customerId: 'new-id' });
  });

  test('offers to open the existing customer on 409', async () => {
    api.createCustomer.mockRejectedValue(
      apiError(409, {
        code: 'CUSTOMER_EXISTS',
        customer: { id: 'existing-id', name: 'Ramesh K' },
        message: 'exists',
      }),
    );
    const { navigation, screen } = await openManualForm();
    await screen.type('Customer name', 'Ramesh Kumar');
    await screen.type('Mobile number', '9876543210');
    await screen.pressButton('Save customer');

    expect(screen.text()).toContain('This customer already exists');
    await screen.pressButton('Open existing customer');
    expect(navigation.replace).toHaveBeenCalledWith('Ledger', { customerId: 'existing-id' });
  });

  test('a picked contact pre-fills the form with source contacts', async () => {
    api.createCustomer.mockResolvedValue(customer({ id: 'new-id' }));
    const navigation = makeNavigation();
    const screen = await render(
      <AddCustomerScreen
        navigation={navigation}
        route={{ params: { contact: { name: 'Sunita Devi', phone: '9000000002' } } } as any}
      />,
    );

    expect(screen.input('Customer name').props.value).toBe('Sunita Devi');
    expect(screen.input('Mobile number').props.value).toBe('9000000002');
    expect(api.createCustomer).not.toHaveBeenCalled();

    await screen.pressButton('Save customer');
    expect(api.createCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Sunita Devi', source: 'contacts' }),
    );
  });

  test('email is optional, validated only when typed, and sent trimmed', async () => {
    api.createCustomer.mockResolvedValue(customer({ id: 'new-id' }));
    const { screen } = await openManualForm();
    const disabled = () => screen.findButton('Save customer').props.accessibilityState?.disabled;
    expect(screen.text()).toContain('Email (optional)');
    expect(screen.input('Email (optional)').props.keyboardType).toBe('email-address');
    expect(screen.input('Email (optional)').props.autoCapitalize).toBe('none');

    await screen.type('Customer name', 'Ramesh Kumar');
    await screen.type('Mobile number', '9876543210');
    expect(disabled()).toBe(false);

    await screen.type('Email (optional)', 'not-an-email');
    expect(disabled()).toBe(true);

    await screen.type('Email (optional)', '  ramesh@example.com ');
    await screen.pressButton('Save customer');
    expect(api.createCustomer).toHaveBeenLastCalledWith(
      expect.objectContaining({ email: 'ramesh@example.com' }),
    );
  });

  test('an empty email is not sent', async () => {
    api.createCustomer.mockResolvedValue(customer({ id: 'new-id' }));
    const { screen } = await openManualForm();
    await screen.type('Customer name', 'Ramesh Kumar');
    await screen.type('Mobile number', '9876543210');
    await screen.pressButton('Save customer');
    expect(api.createCustomer.mock.calls[0][0]).not.toHaveProperty('email');
  });

  test("a picked contact's email is pre-filled and still editable", async () => {
    const screen = await render(
      <AddCustomerScreen
        navigation={makeNavigation()}
        route={
          {
            params: { contact: { email: 'sunita@example.com', name: 'Sunita Devi', phone: '9000000002' } },
          } as any
        }
      />,
    );
    expect(screen.input('Email (optional)').props.value).toBe('sunita@example.com');
    await screen.type('Email (optional)', '');
    expect(screen.input('Email (optional)').props.value).toBe('');
  });

  test('permission granted opens the contact list', async () => {
    jest.spyOn(contactsService, 'requestContactsAccess').mockResolvedValueOnce('granted');
    const navigation = makeNavigation();
    const screen = await render(
      <AddCustomerScreen navigation={navigation} route={{ params: undefined } as any} />,
    );
    await screen.press('Choose from contacts');
    expect(navigation.navigate).toHaveBeenCalledWith('ContactPicker');
  });

  test('permission denied falls back to manual entry with a message', async () => {
    jest.spyOn(contactsService, 'requestContactsAccess').mockResolvedValueOnce('denied');
    const screen = await render(
      <AddCustomerScreen navigation={makeNavigation()} route={{ params: undefined } as any} />,
    );
    await screen.press('Choose from contacts');
    expect(screen.text()).toContain('Contacts permission was not given');
    expect(screen.input('Customer name').props.value).toBe('');
  });

  test('permission blocked offers Open settings', async () => {
    jest.spyOn(contactsService, 'requestContactsAccess').mockResolvedValueOnce('blocked');
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const screen = await render(
      <AddCustomerScreen navigation={makeNavigation()} route={{ params: undefined } as any} />,
    );
    await screen.press('Choose from contacts');
    expect(screen.text()).toContain('Contacts access is turned off');
    await screen.pressButton('Open settings');
    expect(openSettings).toHaveBeenCalled();
  });
});

