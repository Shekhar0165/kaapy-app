import React from 'react';
import { Clipboard } from 'react-native';

import * as historyApi from '../src/api/history';
import type { RecordDetails } from '../src/api/history';
import * as customerApi from '../src/customer/api';
import { TransactionDetailsScreen, type TransactionViewer } from '../src/screens/TransactionDetailsScreen';
import { palette } from '../src/theme/theme';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/history');
jest.mock('../src/customer/api', () => ({
  ...jest.requireActual('../src/customer/api'),
  fetchCustomerRecord: jest.fn(),
  restoreCustomerSession: jest.fn(() => Promise.resolve(false)),
}));

jest.setTimeout(30000);

const shopFetch = jest.mocked(historyApi.fetchShopRecord);
const customerFetch = jest.mocked(customerApi.fetchCustomerRecord);

// 1 Dec 2026, 12:00 PM India time.
const NOON = '2026-12-01T06:30:00.000Z';

const shopGave: RecordDetails = {
  amount: 120000,
  at: NOON,
  balanceAfter: 465000,
  customer: { id: 'c1', name: 'Ramesh Kumar' },
  moneyMoved: { kaapyPaidShop: 60000, walletPaid: 60000 },
  note: 'Ration',
  notification: { status: 'sms_sent' },
  ref: 'KP-AB12-CD34',
  related: [{ amount: 60000, ref: 'KP-WA11-ET22', source: 'entry', type: 'wallet_paid' }],
  shop: { id: 's1', name: 'Sharma General Store' },
  source: 'entry',
  type: 'gave',
};

const customerPayment: RecordDetails = {
  allocation: {
    kaapyDebt: 5000,
    shops: [{ amount: 10000, khataId: 'k1', shopId: 's1', shopName: 'Sharma Store' }],
    wallet: 20000,
  },
  amount: 35000,
  at: NOON,
  customer: { id: 'a1', name: 'Ravi' },
  paidAt: NOON,
  ref: 'KP-PY34-NP56',
  related: [{ amount: 10000, ref: 'KP-EN78-TR90', source: 'entry', type: 'paid_online' }],
  source: 'payment',
  status: 'paid',
};

const failedWithdrawal: RecordDetails = {
  amount: 50000,
  at: NOON,
  bank: { accountNumberLast4: '1234', bankName: 'HDFC Bank' },
  failureReason: 'Account closed',
  feesDeducted: 500,
  netAmount: 49500,
  paidAt: null,
  payBy: '2026-12-02T06:30:00.000Z',
  paymentReference: null,
  ref: 'WD-JK90-LM12',
  shop: { id: 's1', name: 'Sharma General Store' },
  source: 'withdrawal',
  status: 'failed',
};

beforeEach(() => {
  shopFetch.mockReset();
  customerFetch.mockReset();
  jest.mocked(Clipboard.setString).mockClear();
});

async function open(ref: string, viewer: TransactionViewer, navigation = makeNavigation()) {
  const screen = await render(
    <TransactionDetailsScreen
      navigation={navigation}
      route={{ key: 'TransactionDetails', name: 'TransactionDetails', params: { ref } }}
      viewer={viewer}
    />,
    { withShop: false },
  );
  return { navigation, screen };
}

function colorOf(screen: Awaited<ReturnType<typeof render>>, text: string) {
  const [node] = screen.root.findAll(
    (item) => String(item.type) === 'Text' && [item.props.children].flat().join('') === text,
  );
  return [node.props.style].flat(Infinity).reduce((color, style) => style?.color ?? color, undefined);
}

describe('transaction details', () => {
  test('a shop "You gave" with how the money moved and a linked record', async () => {
    shopFetch.mockResolvedValue(shopGave);
    const { navigation, screen } = await open('KP-AB12-CD34', 'shop');
    expect(shopFetch).toHaveBeenCalledWith('KP-AB12-CD34');
    expect(customerFetch).not.toHaveBeenCalled();

    const text = screen.text();
    expect(text).toContain('Transaction details');
    expect(text).toContain('You gave');
    expect(text).toContain('1 Dec 2026, 12:00 PM');
    expect(text).toContain('Transaction ID');
    expect(text).toContain('KP-AB12-CD34');
    expect(text).toContain('Customer\nRamesh Kumar');
    expect(text).toContain('Note\nRation');
    expect(text).toContain('Balance after this\nDue ₹4,650');
    expect(text).toContain('Message to customer\nSMS sent');
    expect(text).toContain('How the money moved');
    expect(text).toContain('Kaapy paid you ₹600');
    expect(text).toContain("₹600 from Ramesh Kumar's Kaapy wallet");
    expect(text).toContain('Paid from Kaapy wallet · ₹600');
    expect(text).toContain('KP-WA11-ET22');
    // "You gave" is orange, like the khata.
    expect(colorOf(screen, '₹1,200')).toBe(palette.due);

    await screen.press('Paid from Kaapy wallet · ₹600. KP-WA11-ET22');
    expect(navigation.push).toHaveBeenCalledWith('TransactionDetails', { ref: 'KP-WA11-ET22' });

    await screen.pressButton('Open khata');
    expect(navigation.navigate).toHaveBeenCalledWith('MainTabs', {
      params: { initial: false, params: { customerId: 'c1' }, screen: 'Ledger' },
      screen: 'Customers',
    });
  });

  test('opened from the khata: no "Open khata"', async () => {
    shopFetch.mockResolvedValue(shopGave);
    const screen = await render(
      <TransactionDetailsScreen
        navigation={makeNavigation()}
        route={{ key: 'TransactionDetails', name: 'TransactionDetails', params: { fromKhata: true, ref: 'KP-AB12-CD34' } }}
        viewer="shop"
      />,
      { withShop: false },
    );
    expect(screen.text()).toContain('KP-AB12-CD34');
    expect(screen.findButton('Open khata')).toBeUndefined();
  });

  test("a customer's online payment and where it went", async () => {
    customerFetch.mockResolvedValue(customerPayment);
    const { navigation, screen } = await open('KP-PY34-NP56', 'customer');
    expect(customerFetch).toHaveBeenCalledWith('KP-PY34-NP56');
    expect(shopFetch).not.toHaveBeenCalled();

    const text = screen.text();
    expect(text).toContain('You paid online');
    expect(text).toContain('₹350');
    expect(text).toContain('Paid');
    expect(text).toContain('₹50 to Kaapy');
    expect(text).toContain('₹100 to Sharma Store');
    expect(text).toContain('₹200 to your Kaapy wallet');
    // The customer's own name is not shown back to them, and a payment has no khata to open.
    expect(text).not.toContain('Ravi');
    expect(screen.findButton('Open khata')).toBeUndefined();
    expect(colorOf(screen, '₹350')).toBe(palette.teal);

    await screen.press('You paid online · ₹100. KP-EN78-TR90');
    expect(navigation.push).toHaveBeenCalledWith('TransactionDetails', { ref: 'KP-EN78-TR90' });
  });

  test("a customer's udhaar Kaapy paid for, in the customer's words", async () => {
    customerFetch.mockResolvedValue({
      amount: 50000,
      at: NOON,
      balanceAfter: -2000,
      customer: { id: 'k1', name: 'Ravi' },
      moneyMoved: { kaapyPaidShop: 50000 },
      note: null,
      ref: 'KP-UD12-HR34',
      shop: { id: 's1', name: 'Sharma General Store' },
      source: 'entry',
      type: 'gave',
    });
    const { navigation, screen } = await open('KP-UD12-HR34', 'customer');
    const text = screen.text();
    expect(text).toContain('You took');
    expect(text).toContain('Shop\nSharma General Store');
    expect(text).toContain('Balance after this\nAdvance ₹20');
    expect(text).toContain('Kaapy paid the shop ₹500 for you (you owe Kaapy)');
    expect(text).not.toContain('Message to customer');
    await screen.pressButton('Open khata');
    expect(navigation.navigate).toHaveBeenCalledWith('CustomerKhata', { khataId: 'k1' });
  });

  test('a failed withdrawal: red, with the reason and the fee', async () => {
    shopFetch.mockResolvedValue(failedWithdrawal);
    const { screen } = await open('WD-JK90-LM12', 'shop');
    const text = screen.text();
    expect(text).toContain('Withdrawal to HDFC Bank •••• 1234');
    expect(text).toContain('Failed');
    expect(text).toContain('Account closed. The money is back in your Kaapy balance.');
    expect(text).toContain('₹5 kept for Kaapy');
    expect(text).toContain('You get ₹495');
    expect(text).toContain('WD-JK90-LM12');
    expect(text).not.toContain('Details');
    expect(colorOf(screen, '₹500')).toBe(palette.danger);
    expect(screen.findButton('Open khata')).toBeUndefined();
  });

  test('Copy puts the transaction ID on the clipboard and says so', async () => {
    shopFetch.mockResolvedValue(shopGave);
    const { screen } = await open('KP-AB12-CD34', 'shop');
    expect(screen.text()).not.toContain('Transaction ID copied');
    await screen.press('Copy transaction ID KP-AB12-CD34');
    expect(Clipboard.setString).toHaveBeenCalledWith('KP-AB12-CD34');
    expect(screen.text()).toContain('Transaction ID copied');
  });

  test('not found (404): a plain message, no Try again', async () => {
    shopFetch.mockRejectedValue(apiError(404, { message: 'Record not found' }));
    const { screen } = await open('KP-ZZZZ-ZZZZ', 'shop');
    expect(screen.text()).toContain('This transaction was not found.');
    expect(screen.findButton('Try again')).toBeUndefined();
  });

  test('a server error, then Try again', async () => {
    customerFetch.mockRejectedValueOnce(apiError(500, {})).mockResolvedValueOnce(customerPayment);
    const { screen } = await open('KP-PY34-NP56', 'customer');
    expect(screen.text()).toContain('Something went wrong on our side');
    await screen.pressButton('Try again');
    expect(screen.text()).toContain('₹50 to Kaapy');
    expect(customerFetch).toHaveBeenCalledTimes(2);
  });

  test('shows a skeleton while loading', async () => {
    shopFetch.mockReturnValue(new Promise(() => undefined));
    const { screen } = await open('KP-AB12-CD34', 'shop');
    expect(screen.root.findAll((node) => node.props.testID === 'skeleton').length).toBeGreaterThan(0);
  });
});
