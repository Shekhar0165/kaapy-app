import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import * as customerEvents from '../src/api/customerEvents';
import * as requestsApi from '../src/api/khataRequests';
import type { ShopKhataRequest } from '../src/api/khataRequests';
import * as shopApi from '../src/api/shop';
import { KhataRequestsScreen } from '../src/screens/KhataRequestsScreen';
import * as kycApi from '../src/api/kyc';
import { ShopQrScreen } from '../src/screens/ShopQrScreen';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/khataRequests', () => ({
  ...jest.requireActual('../src/api/khataRequests'),
  acceptKhataRequest: jest.fn(),
  declineKhataRequest: jest.fn(),
  fetchKhataRequests: jest.fn(),
  fetchShopQr: jest.fn(),
}));

jest.setTimeout(30000);

const api = jest.mocked(requestsApi);

function request(overrides: Partial<ShopKhataRequest> = {}): ShopKhataRequest {
  return {
    createdAt: new Date().toISOString(),
    id: 'req-1',
    khataId: null,
    name: 'Ramesh',
    phone: '+919876543210',
    source: 'qr',
    status: 'pending',
    ...overrides,
  };
}

/** The name field inside the card for this request. */
const nameField = (screen: Awaited<ReturnType<typeof render>>, index = 0) =>
  screen.root.findAll((node) => node.props.placeholder === "Customer's name" && typeof node.props.onChangeText === 'function')[index];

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
  api.fetchShopQr.mockResolvedValue({ code: 'Ab3dEf5hIj7lMn9p', value: 'kaapy://shop/Ab3dEf5hIj7lMn9p' });
  api.fetchKhataRequests.mockResolvedValue({
    items: [request(), request({ id: 'req-2', name: null, phone: '+919811111111', source: 'app' })],
    pendingCount: 2,
  });
});

describe('Shop QR code', () => {
  test("shows the shop's QR code with its name", async () => {
    const screen = await render(<ShopQrScreen navigation={makeNavigation()} />);
    const text = screen.text();
    expect(text).toContain('My shop QR');
    expect(text).toContain('Sharma General Store');
    expect(text).toContain('kaapy://shop/Ab3dEf5hIj7lMn9p');
  });

  test('the card shows how customers join, and KYC verified when it is done', async () => {
    jest.spyOn(kycApi, 'fetchShopKyc').mockResolvedValueOnce({
      aadhaarLast4: '1234',
      available: true,
      decidedAt: null,
      nameOnCard: null,
      rejectCode: null,
      rejectReason: null,
      required: true,
      status: 'verified',
      submittedAt: null,
    });
    const screen = await render(<ShopQrScreen navigation={makeNavigation()} />);
    const text = screen.text();
    expect(text).toContain('KYC verified');
    expect(text).toContain('Scan with the Kaapy app to open your khata');
    expect(text).toContain('How customers join');
    expect(text).toContain('Their request shows on your Customers tab.');
  });

  test('a failed load offers Try again', async () => {
    api.fetchShopQr.mockRejectedValueOnce(apiError(500, {}));
    const screen = await render(<ShopQrScreen navigation={makeNavigation()} />);
    expect(screen.text()).toContain('Something went wrong on our side');
    await screen.pressButton('Try again');
    expect(screen.text()).toContain('kaapy://shop/Ab3dEf5hIj7lMn9p');
  });
});

describe('Khata requests inbox', () => {
  test('lists who asked and how; accept opens the khata with the confirmed name', async () => {
    const changed = jest.spyOn(customerEvents, 'emitCustomersChanged');
    api.acceptKhataRequest.mockResolvedValue({ customerId: 'c9', request: request({ status: 'accepted' }) });
    const screen = await render(<KhataRequestsScreen navigation={makeNavigation()} route={{} as any} />);
    const text = screen.text();
    expect(text).toContain('Ramesh');
    expect(text).toContain('+91 98765 43210');
    expect(text).toContain('Scanned your QR');
    expect(text).toContain('+91 98111 11111');
    expect(text).toContain('Asked in the app');
    // The customer's own name is filled in; the owner can change it.
    expect(nameField(screen, 0).props.value).toBe('Ramesh');
    await ReactTestRenderer.act(async () => nameField(screen, 0).props.onChangeText('Ramesh Kumar'));

    await screen.press('Accept khata request from Ramesh');
    expect(api.acceptKhataRequest).toHaveBeenCalledWith('req-1', 'Ramesh Kumar');
    expect(changed).toHaveBeenCalled();
    expect(screen.text()).toContain('Khata started for Ramesh Kumar');
    expect(screen.text()).not.toContain('Scanned your QR');
  });

  test('a customer with no name needs one before accepting', async () => {
    const screen = await render(<KhataRequestsScreen navigation={makeNavigation()} route={{} as any} />);
    await screen.press('Accept khata request from +91 98111 11111');
    expect(api.acceptKhataRequest).not.toHaveBeenCalled();
    expect(screen.text()).toContain('Enter at least 2 letters.');
  });

  test('decline removes the request', async () => {
    api.declineKhataRequest.mockResolvedValue(request({ status: 'declined' }));
    const screen = await render(<KhataRequestsScreen navigation={makeNavigation()} route={{} as any} />);
    await screen.press('Decline khata request from Ramesh');
    expect(api.declineKhataRequest).toHaveBeenCalledWith('req-1');
    expect(screen.text()).toContain('Request declined');
    expect(screen.text()).not.toContain('Scanned your QR');
  });

  test('a request answered elsewhere just disappears; other errors are shown', async () => {
    api.declineKhataRequest.mockRejectedValueOnce(apiError(409, { code: 'request_closed', message: 'x' }));
    api.acceptKhataRequest.mockRejectedValueOnce(apiError(500, {}));
    const screen = await render(<KhataRequestsScreen navigation={makeNavigation()} route={{} as any} />);
    await screen.press('Decline khata request from Ramesh');
    expect(screen.text()).not.toContain('Scanned your QR');
    await ReactTestRenderer.act(async () => nameField(screen, 0).props.onChangeText('Suresh'));
    await screen.press('Accept khata request from +91 98111 11111');
    expect(screen.text()).toContain('Something went wrong on our side');
  });

  test('empty inbox', async () => {
    api.fetchKhataRequests.mockResolvedValue({ items: [], pendingCount: 0 });
    const screen = await render(<KhataRequestsScreen navigation={makeNavigation()} route={{} as any} />);
    expect(screen.text()).toContain('No requests right now');
  });
});
