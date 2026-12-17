import React from 'react';
import RazorpayCheckout from 'react-native-razorpay';

import * as withdrawalsApi from '../src/api/withdrawals';
import type { BankDetails, Withdrawal, WithdrawalList } from '../src/api/withdrawals';
import { KaapyCreditCard } from '../src/components/KaapyCreditCard';
import * as customerApi from '../src/customer/api';
import type { Payment, PaymentOrder, PaymentSummary } from '../src/customer/api';
import { BankAccountScreen } from '../src/screens/BankAccountScreen';
import { CustomerPayScreen } from '../src/screens/customer/CustomerPayScreen';
import { WithdrawScreen } from '../src/screens/WithdrawScreen';
import { entryColors, palette } from '../src/theme/theme';
import { customerEntryTitle, shopEntryTitle } from '../src/utils/entryText';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/customer/api', () => ({
  ...jest.requireActual('../src/customer/api'),
  createPaymentOrder: jest.fn(),
  fetchCustomerCredit: jest.fn(),
  fetchPayments: jest.fn(),
  fetchPaymentSummary: jest.fn(),
  restoreCustomerSession: jest.fn(),
  verifyPayment: jest.fn(),
}));
jest.mock('../src/api/withdrawals', () => ({
  ...jest.requireActual('../src/api/withdrawals'),
  fetchBank: jest.fn(),
  fetchWithdrawals: jest.fn(),
  lookupIfsc: jest.fn(),
  saveBank: jest.fn(),
  withdraw: jest.fn(),
}));

jest.setTimeout(30000);

const api = jest.mocked(customerApi);
const shopApi = jest.mocked(withdrawalsApi);
const checkoutOpen = jest.mocked(RazorpayCheckout.open);

function summary(overrides: Partial<PaymentSummary> = {}): PaymentSummary {
  return {
    due: {
      kaapyDebt: 5000,
      shops: [{ balance: 10000, khataId: 'k1', shopId: 's1', shopName: 'Sharma General Store' }],
      total: 15000,
    },
    enabled: true,
    maxAmount: 10000000,
    minAmount: 100,
    wallet: 0,
    ...overrides,
  };
}

const order: PaymentOrder = {
  amount: 50000,
  currency: 'INR',
  description: 'Pay your Kaapy dues',
  keyId: 'rzp_test_key',
  name: 'Kaapy',
  orderId: 'order_1',
  paymentId: 'p1',
  prefill: { contact: '+919876543210', email: 'asha@example.com' },
};

const paidPayment: Payment = {
  allocation: {
    kaapyDebt: 5000,
    shops: [{ amount: 10000, khataId: 'k1', shopName: 'Sharma General Store' }],
    wallet: 35000,
  },
  amount: 50000,
  createdAt: '2026-12-09T06:00:00.000Z',
  id: 'p1',
  orderId: 'order_1',
  paidAt: '2026-12-09T06:01:00.000Z',
  ref: null,
  status: 'paid',
};

const bank: BankDetails = {
  accountNumberLast4: '1234',
  accountType: 'savings',
  bankName: 'State Bank of India',
  branch: 'MG Road',
  city: 'Pune',
  holderName: 'Rakesh Sharma',
  ifsc: 'SBIN0001234',
  updatedAt: '2026-12-01T06:00:00.000Z',
};

function withdrawal(overrides: Partial<Withdrawal> = {}): Withdrawal {
  return {
    amount: 50000,
    bank: { accountNumberLast4: '1234', bankName: 'State Bank of India', holderName: 'Rakesh Sharma', ifsc: 'SBIN0001234' },
    createdAt: '2026-12-09T06:00:00.000Z',
    failureReason: null,
    feesDeducted: 100,
    id: 'w1',
    netAmount: 49900,
    paidAt: null,
    payBy: '2026-12-10T06:00:00.000Z',
    paymentReference: null,
    ref: null,
    status: 'pending',
    ...overrides,
  };
}

function withdrawals(overrides: Partial<WithdrawalList> = {}): WithdrawalList {
  return { available: 49900, balance: 50000, feesOwed: 100, items: [], pendingTotal: 0, ...overrides };
}

beforeEach(() => {
  jest.clearAllMocks();
  api.restoreCustomerSession.mockResolvedValue(false);
  api.fetchPaymentSummary.mockResolvedValue(summary());
  api.fetchPayments.mockResolvedValue([]);
  api.createPaymentOrder.mockResolvedValue(order);
  api.verifyPayment.mockResolvedValue(paidPayment);
  shopApi.fetchBank.mockResolvedValue(bank);
  shopApi.fetchWithdrawals.mockResolvedValue(withdrawals());
  shopApi.withdraw.mockResolvedValue(withdrawal());
  shopApi.lookupIfsc.mockResolvedValue({
    bank: 'State Bank of India',
    branch: 'MG Road',
    city: 'Pune',
    ifsc: 'SBIN0001234',
    state: 'Maharashtra',
  });
  shopApi.saveBank.mockResolvedValue(bank);
});

const renderPay = (navigation = makeNavigation()) =>
  render(<CustomerPayScreen navigation={navigation} route={{} as any} />, { withShop: false });

describe('Pay (customer)', () => {
  test('order, Checkout, verify, then the split of the payment', async () => {
    const navigation = makeNavigation();
    const screen = await renderPay(navigation);
    const text = screen.text();
    expect(text).toContain('You owe');
    expect(text).toContain('₹150');
    expect(text).toContain('Kaapy');
    expect(text).toContain('Sharma General Store');
    expect(text).toContain('We clear what you owe Kaapy, then your shops, oldest first.');
    // The full due by default; ₹500 from the quick chips.
    expect(screen.findButton('Pay ₹150')).toBeTruthy();
    await screen.pressButton('₹500');
    await screen.pressButton('Pay ₹500');

    expect(api.createPaymentOrder).toHaveBeenCalledWith(50000);
    expect(checkoutOpen).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 50000, currency: 'INR', key: 'rzp_test_key', order_id: 'order_1' }),
    );
    expect(api.verifyPayment).toHaveBeenCalledWith({ orderId: 'order_1', razorpayPaymentId: 'pay_test', signature: 'sig_test' });
    const done = screen.text();
    expect(done).toContain('Payment done');
    expect(done).toContain('What you owed Kaapy');
    expect(done).toContain('₹50');
    expect(done).toContain('₹100');
    expect(done).toContain('To your Kaapy wallet');
    expect(done).toContain('₹350');

    await screen.pressButton('Done');
    expect(navigation.goBack).toHaveBeenCalled();
  });

  test('closing Checkout is quiet; a failed payment says so', async () => {
    const screen = await renderPay();
    checkoutOpen.mockRejectedValueOnce({ code: 2, description: 'Payment cancelled by user' });
    await screen.pressButton('Pay ₹150');
    expect(api.verifyPayment).not.toHaveBeenCalled();
    expect(screen.text()).not.toContain('did not go through');
    expect(screen.findButton('Pay ₹150')).toBeTruthy();

    checkoutOpen.mockRejectedValueOnce({ code: 1, description: 'Payment failed' });
    await screen.pressButton('Pay ₹150');
    expect(screen.text()).toContain('The payment did not go through. Please try again.');
    expect(api.verifyPayment).not.toHaveBeenCalled();
  });

  test('a verify that fails after Checkout: the payment is applied automatically', async () => {
    api.verifyPayment.mockRejectedValueOnce(apiError(400, { code: 'invalid_signature' }));
    const screen = await renderPay();
    await screen.pressButton('Pay ₹150');
    expect(screen.text()).toContain('Payment received');
    expect(screen.text()).toContain('It will be applied to your khatas automatically in a few minutes.');
  });

  test('an order the server refuses shows its message', async () => {
    api.createPaymentOrder.mockRejectedValueOnce(apiError(503, { code: 'payments_unavailable' }));
    const screen = await renderPay();
    await screen.pressButton('Pay ₹150');
    expect(screen.text()).toContain('Online payments are not available yet. Please try again later.');
    expect(checkoutOpen).not.toHaveBeenCalled();
  });

  test('disabled until Kaapy turns online payments on', async () => {
    api.fetchPaymentSummary.mockResolvedValue(summary({ enabled: false, wallet: 20000 }));
    const screen = await renderPay();
    expect(screen.text()).toContain('Online payments are not available yet');
    expect(screen.text()).toContain('Kaapy wallet ₹200');
    const button = screen.findButton('Pay ₹150');
    expect(button.props.disabled).toBe(true);
    expect(api.createPaymentOrder).not.toHaveBeenCalled();
  });

  test('recent payments under the form', async () => {
    api.fetchPayments.mockResolvedValue([paidPayment]);
    const screen = await renderPay();
    expect(screen.text()).toContain('Kaapy ₹50 · Sharma General Store ₹100 · Wallet ₹350');
    expect(screen.text()).toContain('Paid');
  });
});

describe('Kaapy credit card: wallet and Pay', () => {
  test('shows the wallet in what can be spent', async () => {
    const screen = await render(
      <KaapyCreditCard credit={{ available: 20000, limit: 10000, status: 'on', used: 10000, wallet: 20000 }} />,
      { withShop: false },
    );
    expect(screen.text()).toContain('₹200');
    expect(screen.text()).toContain('Kaapy wallet ₹200');
    expect(screen.text()).toContain('Credit ₹0 of ₹100');
  });

  test('compact: one line of what can still be bought, the limit, and the wallet', async () => {
    const screen = await render(
      <KaapyCreditCard compact credit={{ available: 24000, limit: 10000, status: 'on', used: 6000, wallet: 20000 }} />,
      { withShop: false },
    );
    expect(screen.text()).toContain('You can still buy ₹240 on udhaar');
    expect(screen.text()).toContain('Limit ₹100');
    expect(screen.text()).toContain('Kaapy wallet ₹200');
    expect(screen.text()).not.toContain('Credit ₹40 of ₹100');
  });

  test('blocked: a Pay button', async () => {
    api.fetchCustomerCredit.mockResolvedValue({ credit: { available: 0, limit: 10000, status: 'blocked', used: 0 }, debtTotal: 5000, debts: [], termsAcceptedAt: null });
    const onPay = jest.fn();
    const screen = await render(
      <KaapyCreditCard credit={{ available: 0, limit: 10000, status: 'blocked', used: 0 }} onPay={onPay} />,
      { withShop: false },
    );
    await screen.pressButton('Pay');
    expect(onPay).toHaveBeenCalled();
  });
});

const renderWithdraw = (navigation = makeNavigation()) =>
  render(<WithdrawScreen navigation={navigation} route={{} as any} />, { withShop: false });

describe('Withdraw (shop)', () => {
  test('without a bank account: asks to add one first', async () => {
    shopApi.fetchBank.mockResolvedValue(null);
    const navigation = makeNavigation();
    const screen = await renderWithdraw(navigation);
    expect(screen.text()).toContain('You can withdraw');
    expect(screen.text()).toContain('Add bank account first');
    expect(screen.findButton('Withdraw ₹500')).toBeUndefined();
    await screen.pressButton('Add bank account');
    expect(navigation.navigate).toHaveBeenCalledWith('BankAccount', { fromWithdraw: true });
  });

  test('withdraws the full balance less fees, then says when it arrives', async () => {
    shopApi.fetchWithdrawals.mockResolvedValue(
      withdrawals({
        items: [
          withdrawal({ id: 'w0', paidAt: '2026-12-02T10:00:00.000Z', paymentReference: 'UTR123', status: 'paid' }),
          withdrawal({ failureReason: 'Account closed', id: 'w9', status: 'failed' }),
        ],
      }),
    );
    const screen = await renderWithdraw();
    const text = screen.text();
    expect(text).toContain('₹500');
    expect(text).toContain("Kaapy keeps ₹1: its share of the interest your customers paid you.");
    expect(text).toContain('You get');
    expect(text).toContain('₹499');
    expect(text).toContain('To State Bank of India •••• 1234');
    expect(text).toContain('Ref UTR123');
    expect(text).toContain('Account closed. The money is back in your Kaapy balance.');

    // A lost answer: the retry sends the same request id.
    shopApi.withdraw.mockRejectedValueOnce(new Error('Network Error'));
    await screen.pressButton('Withdraw ₹500');
    expect(screen.text()).toContain('Unable to reach the server.');
    await screen.pressButton('Withdraw ₹500');
    expect(shopApi.withdraw).toHaveBeenCalledTimes(2);
    const [first, second] = shopApi.withdraw.mock.calls;
    expect(first[0]).toBe(50000);
    expect(first[1]).toMatch(/^[0-9a-f-]{36}$/);
    expect(second[1]).toBe(first[1]);

    expect(screen.text()).toContain('Withdrawal requested');
    expect(screen.text()).toContain('This money will arrive in your account within 24 hours.');
  });

  test('more than the balance is refused before sending', async () => {
    const screen = await renderWithdraw();
    await screen.type('Amount to withdraw in rupees', '600');
    await screen.pressButton('Withdraw ₹600');
    expect(screen.text()).toContain('You can withdraw up to ₹500.');
    expect(shopApi.withdraw).not.toHaveBeenCalled();
  });
});

const renderBank = (navigation = makeNavigation()) =>
  render(<BankAccountScreen navigation={navigation} route={{ params: undefined } as any} />, { withShop: false });

describe('Bank account (shop)', () => {
  test('IFSC lookup fills in the bank; mismatched account numbers are caught', async () => {
    shopApi.fetchBank.mockResolvedValue(null);
    const screen = await renderBank();
    await screen.type('Account holder name', 'Rakesh Sharma');
    await screen.type('Account number', '123456781234');
    await screen.type('Confirm account number', '123456781235');
    await screen.type('IFSC code', 'sbin0001234');
    expect(shopApi.lookupIfsc).toHaveBeenCalledWith('SBIN0001234');
    expect(screen.input('IFSC code').props.value).toBe('SBIN0001234');
    expect(screen.text()).toContain('State Bank of India, MG Road, Pune');

    await screen.pressButton('Save bank account');
    expect(screen.text()).toContain('The account numbers do not match.');
    expect(shopApi.saveBank).not.toHaveBeenCalled();

    await screen.type('Confirm account number', '123456781234');
    await screen.pressButton('Current');
    await screen.pressButton('Save bank account');
    expect(shopApi.saveBank).toHaveBeenCalledWith({
      accountNumber: '123456781234',
      accountType: 'current',
      holderName: 'Rakesh Sharma',
      ifsc: 'SBIN0001234',
    });
    expect(screen.text()).toContain('•••• 1234');
    expect(screen.findButton('Edit')).toBeTruthy();
  });

  test('KYC not done: a popup that opens KYC (Not now just closes it)', async () => {
    shopApi.fetchBank.mockResolvedValue(null);
    shopApi.saveBank.mockRejectedValue(apiError(403, { code: 'kyc_required' }));
    const navigation = makeNavigation();
    const screen = await renderBank(navigation);
    await screen.type('Account holder name', 'Rakesh Sharma');
    await screen.type('Account number', '123456781234');
    await screen.type('Confirm account number', '123456781234');
    await screen.type('IFSC code', 'SBIN0001234');
    await screen.pressButton('Save bank account');
    expect(screen.text()).toContain('KYC needed');
    expect(screen.text()).toContain('Complete your KYC (Aadhaar) before adding a bank account or withdrawing.');
    await screen.pressButton('Not now');
    expect(screen.text()).not.toContain('KYC needed');
    expect(navigation.navigate).not.toHaveBeenCalled();

    await screen.pressButton('Save bank account');
    await screen.pressButton('Complete KYC');
    expect(navigation.navigate).toHaveBeenCalledWith('Kyc');
  });

  test('an unknown IFSC shows an error', async () => {
    shopApi.fetchBank.mockResolvedValue(null);
    shopApi.lookupIfsc.mockRejectedValueOnce(apiError(404, { code: 'ifsc_not_found' }));
    const screen = await renderBank();
    await screen.type('IFSC code', 'ABCD0123456');
    expect(screen.text()).toContain('We could not find this IFSC code. Please check it.');
  });

  test('saved details show masked, with Edit', async () => {
    const screen = await renderBank();
    const text = screen.text();
    expect(text).toContain('Rakesh Sharma');
    expect(text).toContain('•••• 1234');
    expect(text).toContain('State Bank of India');
    expect(text).toContain('MG Road, Pune');
    await screen.pressButton('Edit');
    expect(screen.input('IFSC code').props.value).toBe('SBIN0001234');
  });
});

describe('New entry types', () => {
  test('online and wallet payments, for shops and customers, in green', () => {
    expect(shopEntryTitle('paid_online')).toBe('Paid online');
    expect(shopEntryTitle('wallet_paid')).toBe('Paid from Kaapy wallet');
    expect(customerEntryTitle('paid_online')).toBe('You paid online');
    expect(customerEntryTitle('wallet_paid')).toBe('Paid from your Kaapy wallet');
    expect(entryColors.paid_online.main).toBe(palette.teal);
    expect(entryColors.wallet_paid.main).toBe(palette.teal);
  });
});
