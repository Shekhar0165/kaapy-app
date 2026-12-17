import React from 'react';

import * as customersApi from '../src/api/customers';
import type { ApiCustomer } from '../src/api/customers';
import * as shopApi from '../src/api/shop';
import * as transactionsApi from '../src/api/transactions';
import type { ApiTransaction } from '../src/api/transactions';
import { AddEntryScreen } from '../src/screens/AddEntryScreen';
import { LedgerScreen } from '../src/screens/LedgerScreen';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/transactions');
jest.mock('../src/api/customers', () => ({
  ...jest.requireActual('../src/api/customers'),
  fetchCustomer: jest.fn(),
}));
const mockCelebrate = jest.fn();
jest.mock('../src/animations/Success', () => ({
  ...jest.requireActual('../src/animations/Success'),
  useSuccess: () => ({ celebrate: mockCelebrate }),
}));

jest.setTimeout(30000);

const customers = jest.mocked(customersApi);
const transactions = jest.mocked(transactionsApi);

function customer(overrides: Partial<ApiCustomer> = {}): ApiCustomer {
  return {
    balance: 10200,
    createdAt: '2026-10-01T10:00:00.000Z',
    credit: { available: 0, status: 'on' },
    email: null,
    hasApp: true,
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
    amount: 10000,
    balanceAfter: 10000,
    createdAt: new Date().toISOString(),
    customerId: 'c1',
    id: 't1',
    note: null,
    notification: { status: 'skipped' },
    ref: null,
    type: 'gave',
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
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
  customers.fetchCustomer.mockResolvedValue(customer());
  transactions.fetchTransactions.mockResolvedValue({
    balance: 10200,
    items: [
      entry({ amount: 200, balanceAfter: 10200, id: 't2', interestPeriod: '2026-12', kaapyShare: 100, shopShare: 100, type: 'interest' }),
      entry({}),
    ],
    nextCursor: null,
  });
});

describe('Ledger: interest, no cash-out', () => {
  test("shows the month's interest with the shop's 1%, and no cash-out button", async () => {
    const navigation = makeNavigation();
    const screen = await render(<LedgerScreen navigation={navigation} route={{ params: { customerId: 'c1' } } as any} />);
    const text = screen.text();
    expect(text).toContain('Interest (2% this month)');
    expect(text).toContain('you keep ₹1');
    expect(text).not.toMatch(/Cash out|UPI/);
  });

  test('"Paid by Kaapy" entries from before still show', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ balance: 0 }));
    transactions.fetchTransactions.mockResolvedValue({
      balance: 0,
      items: [entry({ amount: 10200, balanceAfter: 0, type: 'kaapy_paid' })],
      nextCursor: null,
    });
    const settled = await render(<LedgerScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1' } } as any} />);
    expect(settled.text()).toContain('Paid by Kaapy');
    expect(settled.text()).toContain('Kaapy paid you this. The customer now owes Kaapy.');
  });
});

describe('Kaapy-paid udhaar the shop withdrew', () => {
  test('₹20 withdrawn, ₹10 given since: the shop sees ₹10 due and the ₹20 received', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ balance: 3000, receivedFromKaapy: 2000, shopDue: 1000 }));
    transactions.fetchTransactions.mockResolvedValue({
      balance: 3000,
      items: [entry({ amount: 1000, balanceAfter: 3000, id: 't3' }), entry({ amount: 2000, balanceAfter: 2000 })],
      nextCursor: null,
      receivedFromKaapy: 2000,
      shopDue: 1000,
    });
    const screen = await render(<LedgerScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1' } } as any} />);
    expect(screen.text()).toContain('₹10');
    expect(screen.text()).toContain('Kaapy paid you ₹20 of this. Ramesh pays Kaapy back.');
    expect(screen.text()).not.toContain('₹30');
  });

  test('all of it withdrawn: settled for the shop', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ balance: 2000, receivedFromKaapy: 2000, shopDue: 0 }));
    transactions.fetchTransactions.mockResolvedValue({
      balance: 2000,
      items: [entry({ amount: 2000, balanceAfter: 2000 })],
      nextCursor: null,
      receivedFromKaapy: 2000,
      shopDue: 0,
    });
    const screen = await render(<LedgerScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1' } } as any} />);
    expect(screen.text()).not.toContain('owes you');
    expect(screen.text()).toContain('Kaapy paid you ₹20 of this.');
  });
});

describe('Udhaar for a customer without Kaapy credit', () => {
  test('off or blocked: says so, and explains the refusal', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ credit: { available: 0, status: 'off' } }));
    transactions.createTransaction.mockRejectedValue(apiError(422, { code: 'credit_off' }));
    const screen = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type: 'gave' } } as any} />,
    );
    expect(screen.text()).toContain("Ramesh hasn't turned on Kaapy credit yet: no udhaar until they do.");
    // Nothing to spend: the amount is refused right as it is typed, without asking the server.
    await screen.type('Amount in rupees', '50');
    expect(screen.text()).toContain("Ramesh hasn't turned on Kaapy credit yet: no udhaar until they do.");
    await screen.pressButton('Save entry');
    expect(transactions.createTransaction).not.toHaveBeenCalled();

    // Owing Kaapy after a cash-out reaches the shop as "can spend ₹0", never why.
    customers.fetchCustomer.mockResolvedValue(customer({ credit: { available: 0, status: 'on' } }));
    const blocked = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type: 'gave' } } as any} />,
    );
    expect(blocked.text()).toContain('Ramesh can spend ₹0 on udhaar.');
    expect(blocked.text()).not.toMatch(/blocked|pay Kaapy/);
  });
});

describe('What the customer can spend, checked as the amount is typed', () => {
  test('₹100 credit + ₹100 wallet: ₹120 is fine, ₹250 is refused before saving', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ balance: 0, credit: { available: 20000, status: 'on' } }));
    transactions.fetchTransactions.mockResolvedValue({ balance: 0, items: [], nextCursor: null });
    transactions.createTransaction.mockResolvedValue({ balance: 12000, transaction: entry({ amount: 12000, toShopWallet: 12000 }) } as any);
    const screen = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type: 'gave' } } as any} />,
    );
    // Only the total they can spend (credit + their wallet), never the parts.
    expect(screen.text()).toContain('Ramesh can spend ₹200 on udhaar.');
    expect(screen.text()).not.toMatch(/wallet|limit/i);

    await screen.type('Amount in rupees', '250');
    expect(screen.text()).toContain("Ramesh can't take ₹250. Enter ₹200 or less.");
    await screen.pressButton('Save entry');
    expect(transactions.createTransaction).not.toHaveBeenCalled();

    await screen.type('Amount in rupees', '120');
    expect(screen.text()).not.toContain("can't take");
    await screen.pressButton('Save entry');
    expect(transactions.createTransaction).toHaveBeenCalledWith('c1', expect.objectContaining({ amountPaise: 12000, type: 'gave' }));
    // Kaapy paid it into the shop's wallet: said right away.
    expect(mockCelebrate).toHaveBeenCalledWith(expect.objectContaining({ note: '₹120 added to your Kaapy wallet' }));
  });

  test('an advance at this shop is used first; You got is never limited', async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ balance: -5000, credit: { available: 10000, status: 'on' } }));
    transactions.fetchTransactions.mockResolvedValue({ balance: -5000, items: [], nextCursor: null });
    const screen = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type: 'gave' } } as any} />,
    );
    expect(screen.text()).toContain('Ramesh can spend ₹100 on udhaar.');
    await screen.type('Amount in rupees', '150');
    expect(screen.text()).not.toContain("can't take");
    await screen.type('Amount in rupees', '151');
    expect(screen.text()).toContain("Ramesh can't take ₹151. Enter ₹150 or less.");

    const got = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type: 'got' } } as any} />,
    );
    await got.type('Amount in rupees', '5000');
    expect(got.text()).not.toContain('can spend');
  });
});

describe('Cash into the customer\'s Kaapy wallet', () => {
  test("the shop's own Kaapy balance must cover it: the refusal says how much fits", async () => {
    customers.fetchCustomer.mockResolvedValue(customer({ credit: { available: 10000, status: 'on' } }));
    transactions.createTransaction.mockRejectedValue(apiError(422, { available: 5000, code: 'shop_balance_low', max: 5000 }));
    const screen = await render(
      <AddEntryScreen navigation={makeNavigation()} route={{ params: { customerId: 'c1', type: 'got' } } as any} />,
    );
    await screen.type('Amount in rupees', '100');
    await screen.pressButton('Save entry');
    expect(transactions.createTransaction).toHaveBeenCalled();
    expect(screen.text()).toContain(
      "Ramesh paid more than they owe. You can save the extra in their Kaapy wallet only up to your money with Kaapy (₹50). Enter ₹50 or less.",
    );
  });
});
