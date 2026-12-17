import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import Share from 'react-native-share';
import ReactTestRenderer from 'react-test-renderer';

import * as customersApi from '../src/api/customers';
import type { ApiCustomer } from '../src/api/customers';
import * as khataRequestsApi from '../src/api/khataRequests';
import * as kycApi from '../src/api/kyc';
import type { KycView } from '../src/api/kyc';
import * as reportsApi from '../src/api/reports';
import type { BalanceReport } from '../src/api/reports';
import * as shopApi from '../src/api/shop';
import * as withdrawalsApi from '../src/api/withdrawals';
import { HomeScreen } from '../src/screens/HomeScreen';
import { ShopQrScreen } from '../src/screens/ShopQrScreen';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/kyc');
jest.mock('../src/api/reports');
jest.mock('../src/api/withdrawals', () => ({
  ...jest.requireActual('../src/api/withdrawals'),
  fetchBank: jest.fn(),
}));
jest.mock('../src/api/khataRequests', () => ({
  ...jest.requireActual('../src/api/khataRequests'),
  fetchKhataRequests: jest.fn(),
  fetchShopQr: jest.fn(),
}));
jest.mock('../src/api/customers', () => ({
  ...jest.requireActual('../src/api/customers'),
  fetchCustomers: jest.fn(),
  getCachedCustomer: jest.fn(() => undefined),
}));

jest.setTimeout(30000);

const customer: ApiCustomer = {
  balance: 0,
  createdAt: '2026-10-01T10:00:00.000Z',
  email: null,
  id: 'c1',
  lastEntryAt: null,
  name: 'Ramesh Kumar',
  phone: '+919876543210',
  updatedAt: '2026-10-01T10:00:00.000Z',
};

const kycNone: KycView = {
  aadhaarLast4: null,
  available: true,
  decidedAt: null,
  nameOnCard: null,
  rejectCode: null,
  rejectReason: null,
  required: true,
  status: 'none',
  submittedAt: null,
};

function report(entries: number): BalanceReport {
  return {
    customersWithDue: 0,
    generatedAt: '2026-12-15T10:00:00.000Z',
    given: 0,
    givenCount: entries,
    period: 'all',
    periodEnd: '2026-12-15T10:00:00.000Z',
    periodStart: null,
    received: 0,
    receivedCount: 0,
    recent: [],
    topDebtors: [],
    totalAdvance: 0,
    totalCustomers: 0,
    totalDue: 0,
  };
}

/** Sets what the server says about the shop: customers, entries, waiting requests, KYC and bank. */
function shopState({ customers = 0, entries = 0, pending = 0, kyc = kycNone, bank = false } = {}) {
  jest.mocked(customersApi.fetchCustomers).mockResolvedValue({
    items: customers ? [customer] : [],
    limit: 30,
    page: 1,
    summary: { customersWithDue: 0, totalCustomers: customers, totalDue: 0 },
    total: customers,
  });
  jest.mocked(reportsApi.fetchBalanceReport).mockResolvedValue(report(entries));
  jest.mocked(khataRequestsApi.fetchKhataRequests).mockResolvedValue({ items: [], pendingCount: pending });
  jest.mocked(kycApi.fetchShopKyc).mockResolvedValue(kyc);
  jest.mocked(withdrawalsApi.fetchBank).mockResolvedValue(
    bank
      ? {
          accountNumberLast4: '1234',
          accountType: 'savings',
          bankName: 'State Bank of India',
          branch: 'Connaught Place',
          city: 'New Delhi',
          holderName: 'Rakesh Sharma',
          ifsc: 'SBIN0001234',
          updatedAt: '2026-12-01T10:00:00.000Z',
        }
      : null,
  );
}

const settle = () => ReactTestRenderer.act(async () => undefined);

async function renderHome(navigation = makeNavigation()) {
  const screen = await render(<HomeScreen navigation={navigation} route={{} as any} />);
  await settle();
  return { navigation, screen };
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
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
  jest.mocked(khataRequestsApi.fetchShopQr).mockResolvedValue({ code: 'Ab3d', value: 'kaapy://shop/Ab3d' });
});

describe('Get started on Home', () => {
  test('compact: the next step with its button, the rest behind See all steps', async () => {
    shopState();
    const { navigation, screen } = await renderHome();
    const text = screen.text();
    expect(text).toContain('Get started');
    expect(text).toContain('Step 1 of 5: Show your QR code to a customer');
    // The later steps stay folded away until asked for.
    expect(text).not.toContain('Complete your KYC');
    expect(text).not.toContain('Add your bank account');
    // The card replaces the KYC banner.
    expect(text).not.toContain('Verify with Aadhaar');
    await screen.pressButton('Show QR code');
    expect(navigation.navigate).toHaveBeenCalledWith('ShopQr');
  });

  test('See all steps opens the full list; Hide steps folds it again', async () => {
    shopState();
    const { screen } = await renderHome();
    await screen.pressButton('See all steps');
    let text = screen.text();
    expect(text).toContain('Accept your first customer');
    expect(text).toContain('Add your first entry');
    expect(text).toContain('Complete your KYC');
    expect(text).toContain('Add your bank account');
    expect(text).toContain("Don't show this list again");
    // The next step's button is not repeated in the list.
    expect(text.split('Show QR code').length - 1).toBe(1);

    await screen.pressButton('Hide steps');
    text = screen.text();
    expect(text).not.toContain('Complete your KYC');
    expect(text).toContain('See all steps');
  });

  test('a later step opens from the full list', async () => {
    shopState();
    const { navigation, screen } = await renderHome();
    await screen.pressButton('See all steps');
    await screen.press('Complete your KYC. Photos of your Aadhaar card and a selfie. Needed before Kaapy can send you money.');
    expect(navigation.navigate).toHaveBeenCalledWith('Kyc');
  });

  test('customers waiting: accepting them is the next step', async () => {
    shopState({ pending: 2 });
    const { navigation, screen } = await renderHome();
    expect(screen.text()).toContain('Step 2 of 5: Accept your first customer');
    await screen.pressButton('See requests');
    expect(navigation.navigate).toHaveBeenCalledWith('KhataRequests');
  });

  test('ticks off what is done; KYC under review counts, the bank account is next', async () => {
    shopState({ customers: 1, entries: 3, kyc: { ...kycNone, status: 'pending_review' } });
    const { navigation, screen } = await renderHome();
    expect(screen.text()).toContain('Step 5 of 5: Add your bank account');
    await screen.pressButton('See all steps');
    expect(screen.text()).toContain('Sent. Kaapy is checking it.');
    await screen.pressButton('Add bank account');
    expect(navigation.navigate).toHaveBeenCalledWith('BankAccount');
  });

  test('opens the first khata for the first entry', async () => {
    shopState({ customers: 1 });
    const { navigation, screen } = await renderHome();
    await screen.pressButton('Open a khata');
    expect(navigation.navigate).toHaveBeenCalledWith('Ledger', { customerId: 'c1' });
  });

  test('leaves out KYC and bank when the server has them switched off', async () => {
    shopState({ kyc: { ...kycNone, available: false } });
    jest.mocked(withdrawalsApi.fetchBank).mockRejectedValue(apiError(503, { code: 'bank_details_unavailable' }));
    const { screen } = await renderHome();
    expect(screen.text()).toContain('Step 1 of 3');
    await screen.pressButton('See all steps');
    expect(screen.text()).not.toContain('Complete your KYC');
    expect(screen.text()).not.toContain('Add your bank account');
  });

  test('gone once everything is done', async () => {
    shopState({ bank: true, customers: 1, entries: 1, kyc: { ...kycNone, status: 'verified' } });
    const { screen } = await renderHome();
    expect(screen.text()).toContain('Ramesh Kumar');
    expect(screen.text()).not.toContain('Get started');
  });

  test("Don't show again asks first, then keeps it hidden", async () => {
    shopState();
    const { screen } = await renderHome();
    await screen.pressButton('See all steps');
    await screen.pressButton("Don't show this list again");
    expect(screen.text()).toContain('Hide this list?');
    await screen.pressPopupButton('Hide');
    expect(screen.text()).not.toContain('Get started');
    // The KYC banner is back in its place.
    expect(screen.text()).toContain('Verify with Aadhaar');
    await screen.unmount();

    const again = await renderHome();
    expect(again.screen.text()).not.toContain('Get started');
  });
});

describe('Shop QR code sharing', () => {
  test('opening the QR code ticks off the first step', async () => {
    shopState();
    await render(<ShopQrScreen navigation={makeNavigation()} />);
    const { screen } = await renderHome();
    expect(screen.text()).toContain('Step 2 of 5');
  });

  test('sends the QR image on WhatsApp', async () => {
    const screen = await render(<ShopQrScreen navigation={makeNavigation()} />);
    await screen.pressButton('Send on WhatsApp');
    expect(Share.shareSingle).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('Sharma General Store'),
        social: 'whatsapp',
        type: 'image/png',
        url: 'data:image/png;base64,UVJQTkc=',
      }),
    );
    expect(Share.open).not.toHaveBeenCalled();
  });

  test('without WhatsApp, falls back to the share sheet', async () => {
    jest.mocked(Share.shareSingle).mockRejectedValueOnce(new Error('not installed'));
    const screen = await render(<ShopQrScreen navigation={makeNavigation()} />);
    await screen.pressButton('Send on WhatsApp');
    expect(Share.open).toHaveBeenCalledWith(expect.objectContaining({ failOnCancel: false, url: 'data:image/png;base64,UVJQTkc=' }));
  });

  test('Share, save or print opens the share sheet', async () => {
    const screen = await render(<ShopQrScreen navigation={makeNavigation()} />);
    await screen.pressButton('Share, save or print');
    expect(Share.open).toHaveBeenCalled();
    expect(Share.shareSingle).not.toHaveBeenCalled();
  });
});
