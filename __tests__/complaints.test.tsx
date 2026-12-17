import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import { firebaseState } from '../__mocks__/firebase-app';
import { messagingListeners } from '../__mocks__/firebase-messaging';
import * as authApi from '../src/api/auth';
import * as complaintsApi from '../src/api/complaints';
import type { Complaint } from '../src/api/complaints';
import * as customersApi from '../src/api/customers';
import * as historyApi from '../src/api/history';
import type { RecordDetails } from '../src/api/history';
import * as khataRequestsApi from '../src/api/khataRequests';
import * as shopApi from '../src/api/shop';
import * as customerApi from '../src/customer/api';
import { RootNavigator, type RootStackParamList } from '../src/navigation';
import { ComplaintDetailsScreen } from '../src/screens/ComplaintDetailsScreen';
import { CustomerComplaintsScreen, ShopComplaintsScreen } from '../src/screens/ComplaintsScreen';
import { HomeScreen } from '../src/screens/HomeScreen';
import { ProfileScreen } from '../src/screens/ProfileScreen';
import { ReportProblemScreen } from '../src/screens/ReportProblemScreen';
import { TransactionDetailsScreen } from '../src/screens/TransactionDetailsScreen';
import type { TransactionViewer } from '../src/utils/entryText';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/history');
jest.mock('../src/api/auth', () => ({
  ...jest.requireActual('../src/api/auth'),
  restoreSession: jest.fn(),
}));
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
jest.mock('../src/api/complaints', () => ({
  ...jest.requireActual('../src/api/complaints'),
  answerShopComplaint: jest.fn(),
  createShopComplaint: jest.fn(),
  fetchShopComplaint: jest.fn(),
  fetchShopComplaintCounts: jest.fn(),
  fetchShopComplaints: jest.fn(),
}));
// Every customer call waits forever unless a test answers it (the whole customer app renders in the push tests).
jest.mock('../src/customer/api', () => {
  const actual = jest.requireActual('../src/customer/api');
  // Local helpers (no network) stay real.
  const keep = new Set(['onCustomerSessionExpired', 'getCustomerTokens', 'clearCustomerTokens']);
  const mocked: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(actual)) {
    mocked[key] = typeof value === 'function' && !keep.has(key) ? jest.fn(() => new Promise(() => undefined)) : value;
  }
  return mocked;
});

jest.setTimeout(30000);

const customer = jest.mocked(customerApi);
const shopComplaints = jest.mocked(complaintsApi);
const shopFetchRecord = jest.mocked(historyApi.fetchShopRecord);

// 1 Dec 2026, 12:00 PM India time.
const NOON = '2026-12-01T06:30:00.000Z';
const LATER = '2026-12-01T08:30:00.000Z';

const customerEntry: RecordDetails = {
  amount: 50000,
  at: NOON,
  canComplain: { kaapy: true, shop: true },
  complaints: [],
  customer: { id: 'k1', name: 'Ravi' },
  ref: 'KP-AB12-CD34',
  shop: { id: 's1', name: 'Sharma General Store' },
  source: 'entry',
  type: 'gave',
};

const customerPayment: RecordDetails = {
  amount: 35000,
  at: NOON,
  canComplain: { kaapy: true, shop: false },
  complaints: [],
  paidAt: NOON,
  ref: 'KP-PY34-NP56',
  source: 'payment',
  status: 'paid',
};

const shopWithdrawal: RecordDetails = {
  amount: 50000,
  at: NOON,
  bank: { accountNumberLast4: '1234', bankName: 'HDFC Bank' },
  canComplain: { kaapy: true, shop: false },
  complaints: [],
  ref: 'WD-JK90-LM12',
  source: 'withdrawal',
  status: 'paid',
};

function complaint(overrides: Partial<Complaint> = {}): Complaint {
  return {
    createdAt: NOON,
    customer: null,
    escalatedFrom: null,
    escalatedTo: null,
    message: 'I took only ₹300',
    raisedBy: 'customer',
    reason: 'wrong_amount',
    recordRef: 'KP-AB12-CD34',
    recordSource: 'entry',
    recordSummary: { amount: 50000, at: NOON, type: 'gave' },
    ref: 'CP-7XK2-9M4Q',
    replies: [],
    resolvedAt: null,
    sentTo: 'shop',
    shop: { id: 's1', name: 'Sharma General Store' },
    status: 'open',
    updatedAt: NOON,
    ...overrides,
  };
}

const pending = () => new Promise<never>(() => undefined);

beforeEach(async () => {
  jest.clearAllMocks();
  for (const fn of Object.values(customer) as unknown[]) {
    if (jest.isMockFunction(fn)) {
      fn.mockReset();
      (fn as jest.Mock).mockImplementation(pending);
    }
  }
  customer.restoreCustomerSession.mockResolvedValue(false);
  jest.mocked(authApi.restoreSession).mockResolvedValue(false);
  shopComplaints.fetchShopComplaintCounts.mockResolvedValue({ receivedOpen: 0 });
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
  firebaseState.configured = false;
  messagingListeners.foreground = [];
  messagingListeners.opened = [];
  await AsyncStorage.clear();
  await AsyncStorage.setItem('@kaapy/languageChosen', 'yes');
});

type Screen = Awaited<ReturnType<typeof render>>;

async function openReport(ref: string, viewer: TransactionViewer, navigation = makeNavigation()) {
  const screen = await render(
    <ReportProblemScreen navigation={navigation} route={{ key: 'ReportProblem', name: 'ReportProblem', params: { ref } }} viewer={viewer} />,
    { withShop: false },
  );
  return { navigation, screen };
}

async function openDetails(ref: string, viewer: TransactionViewer, navigation = makeNavigation()) {
  const screen = await render(
    <ComplaintDetailsScreen
      navigation={navigation}
      route={{ key: 'ComplaintDetails', name: 'ComplaintDetails', params: { ref } }}
      viewer={viewer}
    />,
    { withShop: false },
  );
  return { navigation, screen };
}

/** Chips and option cards say which one is chosen. */
function isSelected(screen: Screen, text: string): boolean {
  const button = screen.findButton(text);
  return Boolean(button?.props.accessibilityState?.selected);
}

describe('Report a problem', () => {
  test('customer: picks the shop or Kaapy, a reason that fits an entry, and sends', async () => {
    customer.fetchCustomerRecord.mockResolvedValue(customerEntry);
    customer.createCustomerComplaint.mockResolvedValue(complaint({ ref: 'CP-NEW1-0001', sentTo: 'kaapy' }));
    const { navigation, screen } = await openReport('KP-AB12-CD34', 'customer');

    const text = screen.text();
    // The record at the top.
    expect(text).toContain('You took');
    expect(text).toContain('₹500');
    expect(text).toContain('KP-AB12-CD34');
    // Both places to send it, nothing chosen yet.
    expect(text).toContain('Tell Sharma General Store');
    expect(text).toContain('The shop can fix wrong entries');
    expect(text).toContain('Tell Kaapy');
    expect(text).toContain("Kaapy's team checks it");
    expect(isSelected(screen, 'Tell Kaapy')).toBe(false);
    // Entry reasons for a customer, and none that don't fit.
    for (const reason of ['Wrong amount', 'This is not mine', 'My payment is missing', 'Something else']) {
      expect(screen.findButton(reason)).toBeDefined();
    }
    expect(text).not.toContain('Money did not reach the bank');

    // Who first.
    await screen.pressButton('Send');
    expect(screen.text()).toContain('Choose who should check it.');
    expect(customer.createCustomerComplaint).not.toHaveBeenCalled();

    await screen.pressButton('Tell Kaapy');
    expect(isSelected(screen, 'Tell Kaapy')).toBe(true);
    await screen.pressButton('Send');
    expect(screen.text()).toContain('Choose what is wrong.');

    await screen.pressButton('Wrong amount');
    await screen.type('Tell us more (optional)', '  I took only ₹300  ');
    expect(screen.text()).toContain('20/500');
    await screen.pressButton('Send');

    expect(customer.createCustomerComplaint).toHaveBeenCalledWith({
      message: 'I took only ₹300',
      reason: 'wrong_amount',
      recordRef: 'KP-AB12-CD34',
      sentTo: 'kaapy',
    });
    expect(screen.text()).toContain('Complaint sent');
    expect(navigation.replace).toHaveBeenCalledWith('ComplaintDetails', { ref: 'CP-NEW1-0001' });
  });

  test('customer: only Kaapy (a payment): chosen already, payment reasons', async () => {
    customer.fetchCustomerRecord.mockResolvedValue(customerPayment);
    customer.createCustomerComplaint.mockResolvedValue(complaint({ ref: 'CP-NEW1-0002', sentTo: 'kaapy' }));
    const { screen } = await openReport('KP-PY34-NP56', 'customer');

    const text = screen.text();
    expect(text).toContain('Tell Kaapy');
    expect(text).not.toContain('Tell Sharma');
    expect(isSelected(screen, 'Tell Kaapy')).toBe(true);
    expect(text.indexOf('My payment is missing')).toBeLessThan(text.indexOf('Wrong amount'));
    expect(text).not.toContain('This is not mine');

    await screen.pressButton('My payment is missing');
    await screen.pressButton('Send');
    expect(customer.createCustomerComplaint).toHaveBeenCalledWith({
      message: undefined,
      reason: 'payment_missing',
      recordRef: 'KP-PY34-NP56',
      sentTo: 'kaapy',
    });
  });

  test('shop: no chooser, always Kaapy; withdrawal reasons', async () => {
    shopFetchRecord.mockResolvedValue(shopWithdrawal);
    shopComplaints.createShopComplaint.mockResolvedValue(complaint({ raisedBy: 'shop', ref: 'CP-SHOP-0001', sentTo: 'kaapy' }));
    const { navigation, screen } = await openReport('WD-JK90-LM12', 'shop');

    const text = screen.text();
    expect(text).toContain('Withdrawal to HDFC Bank •••• 1234');
    expect(text).not.toContain('Tell Kaapy');
    expect(text).toContain("Kaapy's team checks it and replies here.");
    for (const reason of ['Money did not reach the bank', 'Wrong amount', 'Something else']) {
      expect(screen.findButton(reason)).toBeDefined();
    }
    expect(text).not.toContain('This is not mine');
    expect(text).not.toContain('My payment is missing');

    await screen.pressButton('Money did not reach the bank');
    await screen.pressButton('Send');
    expect(shopComplaints.createShopComplaint).toHaveBeenCalledWith({
      message: undefined,
      reason: 'withdrawal_missing',
      recordRef: 'WD-JK90-LM12',
    });
    expect(customer.createCustomerComplaint).not.toHaveBeenCalled();
    expect(navigation.replace).toHaveBeenCalledWith('ComplaintDetails', { ref: 'CP-SHOP-0001' });
  });

  test('shop entry reasons: no "payment missing"', async () => {
    shopFetchRecord.mockResolvedValue({ ...customerEntry, canComplain: { kaapy: true, shop: false }, type: 'interest' });
    const { screen } = await openReport('KP-AB12-CD34', 'shop');
    expect(screen.findButton('Wrong amount')).toBeDefined();
    expect(screen.findButton('This is not mine')).toBeDefined();
    expect(screen.findButton('My payment is missing')).toBeUndefined();
  });

  test('409 complaint_exists: a popup with See it, which opens that complaint', async () => {
    customer.fetchCustomerRecord.mockResolvedValue(customerEntry);
    customer.createCustomerComplaint.mockRejectedValue(
      apiError(409, { code: 'complaint_exists', complaintRef: 'CP-OLD1-0001', message: 'exists', statusCode: 409 }),
    );
    const { navigation, screen } = await openReport('KP-AB12-CD34', 'customer');
    await screen.pressButton('Tell Sharma General Store');
    await screen.pressButton('Wrong amount');
    await screen.pressButton('Send');

    expect(screen.text()).toContain('You already sent a complaint about this');
    await screen.pressPopupButton('See it');
    expect(navigation.replace).toHaveBeenCalledWith('ComplaintDetails', { ref: 'CP-OLD1-0001' });
    expect(customer.createCustomerComplaint).toHaveBeenCalledWith(expect.objectContaining({ sentTo: 'shop' }));
  });

  test('429: five a day', async () => {
    customer.fetchCustomerRecord.mockResolvedValue(customerPayment);
    customer.createCustomerComplaint.mockRejectedValue(
      apiError(429, { code: 'complaint_limit', message: 'limit', statusCode: 429 }),
    );
    const { navigation, screen } = await openReport('KP-PY34-NP56', 'customer');
    await screen.pressButton('Something else');
    await screen.pressButton('Send');
    expect(screen.text()).toContain('You can send 5 complaints a day. Try again tomorrow.');
    expect(navigation.replace).not.toHaveBeenCalled();
  });
});

describe('Complaint details', () => {
  test('customer: status, ID, the record, the conversation, and a reply', async () => {
    const withReply = complaint({ replies: [{ at: LATER, by: 'shop', text: 'We will check the bill.' }] });
    customer.fetchCustomerComplaint.mockResolvedValue(withReply);
    customer.replyToCustomerComplaint.mockResolvedValue({
      ...withReply,
      replies: [...withReply.replies, { at: LATER, by: 'customer', text: 'Thank you' }],
    });
    const { navigation, screen } = await openDetails('CP-7XK2-9M4Q', 'customer');
    expect(customer.fetchCustomerComplaint).toHaveBeenCalledWith('CP-7XK2-9M4Q');

    const text = screen.text();
    expect(text).toContain('Open');
    expect(text).toContain('Complaint ID');
    expect(text).toContain('CP-7XK2-9M4Q');
    expect(text).toContain('You took · ₹500');
    expect(text).toContain('Sent to\nSharma General Store');
    expect(text).toContain('Problem\nWrong amount');
    expect(text).toContain('Message\nI took only ₹300');
    // The shop's reply, with its name.
    expect(text).toContain('Sharma General Store\nWe will check the bill.');

    await screen.press('You took · ₹500. 1 Dec 2026, 12:00 PM. KP-AB12-CD34');
    expect(navigation.push).toHaveBeenCalledWith('TransactionDetails', { ref: 'KP-AB12-CD34' });

    await screen.pressButton('Send reply');
    expect(screen.text()).toContain('Write something first.');
    await screen.type('Add a reply', 'Thank you');
    await screen.pressButton('Send reply');
    expect(customer.replyToCustomerComplaint).toHaveBeenCalledWith('CP-7XK2-9M4Q', 'Thank you');
    expect(screen.text()).toContain('You\nThank you');
    expect(screen.text()).toContain('Reply sent');
  });

  test('customer: Send to Kaapy asks first, then opens the new complaint', async () => {
    customer.fetchCustomerComplaint.mockResolvedValue(complaint({ status: 'rejected', resolvedAt: LATER }));
    customer.escalateCustomerComplaint.mockResolvedValue(
      complaint({ escalatedFrom: 'CP-7XK2-9M4Q', ref: 'CP-KAAP-0001', sentTo: 'kaapy' }),
    );
    const { navigation, screen } = await openDetails('CP-7XK2-9M4Q', 'customer');
    // Closed, but it can still go on to Kaapy.
    expect(screen.text()).toContain('This complaint is closed');
    expect(screen.text()).toContain('Rejected on 1 Dec 2026, 2:00 PM');
    expect(screen.findButton('Send reply')).toBeUndefined();

    await screen.pressButton('Send to Kaapy');
    expect(screen.text()).toContain('Send this to Kaapy?');
    expect(screen.text()).toContain("Kaapy's team will look at this. The shop's replies go with it.");
    expect(customer.escalateCustomerComplaint).not.toHaveBeenCalled();

    await screen.pressPopupButton('Send to Kaapy');
    expect(customer.escalateCustomerComplaint).toHaveBeenCalledWith('CP-7XK2-9M4Q');
    expect(navigation.replace).toHaveBeenCalledWith('ComplaintDetails', { ref: 'CP-KAAP-0001' });
  });

  test('customer: a complaint sent on to Kaapy links both ways; no second Send to Kaapy', async () => {
    customer.fetchCustomerComplaint.mockResolvedValue(complaint({ escalatedTo: 'CP-KAAP-0001' }));
    const { navigation, screen } = await openDetails('CP-7XK2-9M4Q', 'customer');
    expect(screen.findButton('Send to Kaapy')).toBeUndefined();
    await screen.press('Sent on to Kaapy: CP-KAAP-0001');
    expect(navigation.push).toHaveBeenCalledWith('ComplaintDetails', { ref: 'CP-KAAP-0001' });

    await screen.unmount();
    customer.fetchCustomerComplaint.mockResolvedValue(
      complaint({ escalatedFrom: 'CP-7XK2-9M4Q', ref: 'CP-KAAP-0001', sentTo: 'kaapy' }),
    );
    const second = await openDetails('CP-KAAP-0001', 'customer');
    expect(second.screen.text()).toContain('Sent to\nKaapy');
    expect(second.screen.findButton('Send to Kaapy')).toBeUndefined();
    await second.screen.press('Sent on from CP-7XK2-9M4Q');
    expect(second.navigation.push).toHaveBeenCalledWith('ComplaintDetails', { ref: 'CP-7XK2-9M4Q' });
  });

  test('shop on a customer complaint: reply, mark solved and reject all need words; reject asks first', async () => {
    const received = complaint({ customer: { name: 'Ramesh Kumar' } });
    shopComplaints.fetchShopComplaint.mockResolvedValue(received);
    shopComplaints.answerShopComplaint.mockImplementation(async (_ref, answer) => ({
      ...received,
      replies: answer.text ? [{ at: LATER, by: 'shop', text: answer.text }] : [],
      status: answer.status ?? received.status,
    }));
    const { screen } = await openDetails('CP-7XK2-9M4Q', 'shop');

    const text = screen.text();
    expect(text).toContain('From\nFrom Ramesh Kumar');
    expect(text).toContain('Sent to\nYour shop');
    expect(text).toContain('You gave · ₹500');
    expect(screen.findButton('Send to Kaapy')).toBeUndefined();

    for (const action of ['Mark solved', 'Reject', 'Reply']) {
      await screen.pressButton(action);
      expect(screen.text()).toContain('Write a reply first. The customer will read it.');
    }
    expect(shopComplaints.answerShopComplaint).not.toHaveBeenCalled();

    // A first reply also moves it to "Being checked".
    await screen.type('Your reply', 'Checking the bill');
    await screen.pressButton('Reply');
    expect(shopComplaints.answerShopComplaint).toHaveBeenLastCalledWith('CP-7XK2-9M4Q', {
      status: 'in_review',
      text: 'Checking the bill',
    });
    expect(screen.text()).toContain('Being checked');
    expect(screen.text()).toContain('You\nChecking the bill');

    await screen.type('Your reply', 'Fixed the entry');
    await screen.pressButton('Mark solved');
    expect(shopComplaints.answerShopComplaint).toHaveBeenLastCalledWith('CP-7XK2-9M4Q', {
      status: 'resolved',
      text: 'Fixed the entry',
    });
    expect(screen.text()).toContain('Marked solved');
  });

  test('shop: Reject asks first', async () => {
    const received = complaint({ customer: { name: 'Ramesh Kumar' }, status: 'in_review' });
    shopComplaints.fetchShopComplaint.mockResolvedValue(received);
    shopComplaints.answerShopComplaint.mockResolvedValue({ ...received, resolvedAt: LATER, status: 'rejected' });
    const { screen } = await openDetails('CP-7XK2-9M4Q', 'shop');
    await screen.type('Your reply', 'The amount is right');
    await screen.pressButton('Reject');
    expect(screen.text()).toContain('Reject this complaint?');
    expect(shopComplaints.answerShopComplaint).not.toHaveBeenCalled();
    await screen.pressPopupButton('Reject');
    expect(shopComplaints.answerShopComplaint).toHaveBeenCalledWith('CP-7XK2-9M4Q', {
      status: 'rejected',
      text: 'The amount is right',
    });
    expect(screen.text()).toContain('This complaint is closed');
    expect(screen.text()).toContain('Rejected');
  });

  test("shop's own complaint to Kaapy: read only", async () => {
    shopComplaints.fetchShopComplaint.mockResolvedValue(
      complaint({ raisedBy: 'shop', recordRef: 'WD-JK90-LM12', recordSource: 'withdrawal', recordSummary: { amount: 50000, at: NOON }, sentTo: 'kaapy' }),
    );
    const { screen } = await openDetails('CP-7XK2-9M4Q', 'shop');
    const text = screen.text();
    expect(text).toContain('Kaapy will reply here');
    expect(text).toContain('Sent to\nKaapy');
    expect(screen.findButton('Reply')).toBeUndefined();
    expect(screen.findButton('Mark solved')).toBeUndefined();
    expect(screen.root.findAll((node) => node.props.accessibilityLabel === 'Your reply' && 'value' in node.props)).toHaveLength(0);
  });

  test('a closed complaint to Kaapy: no reply box, says it is closed, with Kaapy in the conversation', async () => {
    customer.fetchCustomerComplaint.mockResolvedValue(
      complaint({
        replies: [{ at: LATER, by: 'kaapy', text: 'We fixed it.' }],
        resolvedAt: LATER,
        sentTo: 'kaapy',
        status: 'resolved',
      }),
    );
    const { screen } = await openDetails('CP-7XK2-9M4Q', 'customer');
    const text = screen.text();
    expect(text).toContain('Solved');
    expect(text).toContain('Kaapy\nWe fixed it.');
    expect(text).toContain('Marked solved on 1 Dec 2026, 2:00 PM');
    expect(text).toContain('This complaint is closed');
    expect(screen.findButton('Send reply')).toBeUndefined();
    expect(screen.findButton('Send to Kaapy')).toBeUndefined();
  });

  test('not found (404)', async () => {
    customer.fetchCustomerComplaint.mockRejectedValue(apiError(404, { message: 'Complaint not found' }));
    const { screen } = await openDetails('CP-ZZZZ-ZZZZ', 'customer');
    expect(screen.text()).toContain('This complaint was not found.');
  });
});

describe('Complaint lists', () => {
  test('customer: All, Open and Closed; a row opens the complaint', async () => {
    customer.fetchCustomerComplaints.mockResolvedValue({
      items: [
        complaint({ ref: 'CP-OPEN-0001' }),
        complaint({ ref: 'CP-DONE-0001', resolvedAt: LATER, sentTo: 'kaapy', status: 'resolved' }),
      ],
      nextCursor: null,
    });
    const navigation = makeNavigation();
    const screen = await render(<CustomerComplaintsScreen navigation={navigation} route={{} as any} />, { withShop: false });
    let text = screen.text();
    expect(text).toContain('My complaints');
    expect(text).toContain('Sent to Sharma General Store');
    expect(text).toContain('Sent to Kaapy');
    expect(text).toContain('You took · ₹500');
    expect(text).toContain('Wrong amount · 1 Dec 2026, 12:00 PM');

    await screen.pressButton('Closed');
    text = screen.text();
    expect(text).not.toContain('Sent to Sharma General Store');
    expect(text).toContain('Sent to Kaapy');

    await screen.pressButton('Open');
    expect(screen.text()).toContain('Sent to Sharma General Store');
    await screen.pressButton('Sent to Sharma General Store');
    expect(navigation.navigate).toHaveBeenCalledWith('ComplaintDetails', { ref: 'CP-OPEN-0001' });
  });

  test('customer: skeleton while loading, then the empty state', async () => {
    let answer!: (page: complaintsApi.ComplaintPage) => void;
    customer.fetchCustomerComplaints.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const screen = await render(<CustomerComplaintsScreen navigation={makeNavigation()} route={{} as any} />, { withShop: false });
    expect(screen.root.findAll((node) => node.props.testID === 'skeleton').length).toBeGreaterThan(0);
    await ReactTestRenderer.act(async () => answer({ items: [], nextCursor: null }));
    expect(screen.text()).toContain('No complaints yet');
    expect(screen.text()).toContain('Something wrong with a transaction? Open it and tap Report a problem.');
  });

  test('customer: loads the next page', async () => {
    customer.fetchCustomerComplaints
      .mockResolvedValueOnce({ items: [complaint({ ref: 'CP-PAGE-0001' })], nextCursor: 'next' })
      .mockResolvedValueOnce({ items: [complaint({ ref: 'CP-PAGE-0002', sentTo: 'kaapy' })], nextCursor: null });
    const screen = await render(<CustomerComplaintsScreen navigation={makeNavigation()} route={{} as any} />, { withShop: false });
    // Fewer than a screenful shown: the next page loads by itself.
    expect(customer.fetchCustomerComplaints).toHaveBeenLastCalledWith({ cursor: 'next' });
    expect(screen.text()).toContain('Sent to Kaapy');
  });

  test('shop: From customers first, then Sent to Kaapy', async () => {
    shopComplaints.fetchShopComplaints.mockImplementation(async ({ box }) =>
      box === 'received'
        ? { items: [complaint({ customer: { name: 'Ramesh Kumar' } })], nextCursor: null }
        : {
            items: [
              complaint({
                raisedBy: 'shop',
                reason: 'withdrawal_missing',
                recordRef: 'WD-JK90-LM12',
                recordSource: 'withdrawal',
                recordSummary: { amount: 50000, at: NOON },
                ref: 'CP-MINE-0001',
                sentTo: 'kaapy',
              }),
            ],
            nextCursor: null,
          },
    );
    const navigation = makeNavigation();
    const screen = await render(<ShopComplaintsScreen navigation={navigation} route={{} as any} />, { withShop: false });
    expect(shopComplaints.fetchShopComplaints).toHaveBeenCalledWith({ box: 'received', cursor: null });
    let text = screen.text();
    expect(text).toContain('From Ramesh Kumar');
    expect(text).toContain('You gave · ₹500');
    expect(text).toContain('Needs your reply');

    await screen.pressButton('Sent to Kaapy');
    expect(shopComplaints.fetchShopComplaints).toHaveBeenLastCalledWith({ box: 'mine', cursor: null });
    text = screen.text();
    expect(text).not.toContain('From Ramesh Kumar');
    expect(text).toContain('Money did not reach the bank');
    await screen.pressButton('Money did not reach the bank · 1 Dec 2026, 12:00 PM');
    expect(navigation.navigate).toHaveBeenCalledWith('ComplaintDetails', { ref: 'CP-MINE-0001' });
  });

  test('Profile: a Complaints row with the count waiting for a reply', async () => {
    shopComplaints.fetchShopComplaintCounts.mockResolvedValue({ receivedOpen: 2 });
    const navigation = makeNavigation();
    const screen = await render(<ProfileScreen navigation={navigation} route={{} as any} />);
    expect(screen.text()).toContain('2 waiting for your reply');
    await screen.press('Complaints: 2 waiting for your reply');
    expect(navigation.navigate).toHaveBeenCalledWith('ShopComplaints');
  });

  test('Profile: no count when nothing is waiting', async () => {
    const screen = await render(<ProfileScreen navigation={makeNavigation()} route={{} as any} />);
    expect(screen.text()).toContain('Complaints');
    expect(screen.text()).not.toContain('waiting for your reply');
  });

  test('Home: a small banner while customer complaints need a reply', async () => {
    jest.mocked(customersApi.fetchCustomers).mockResolvedValue({
      items: [],
      limit: 30,
      page: 1,
      summary: { customersWithDue: 0, totalCustomers: 0, totalDue: 0 },
      total: 0,
    });
    shopComplaints.fetchShopComplaintCounts.mockResolvedValue({ receivedOpen: 2 });
    const navigation = makeNavigation();
    const screen = await render(<HomeScreen navigation={navigation} route={{} as any} />);
    expect(screen.text()).toContain('2 customer complaints need your reply');
    await screen.pressButton('2 customer complaints need your reply');
    expect(navigation.navigate).toHaveBeenCalledWith('ShopComplaints');

    // Answered elsewhere: the banner goes.
    shopComplaints.fetchShopComplaintCounts.mockResolvedValue({ receivedOpen: 0 });
    await ReactTestRenderer.act(async () => complaintsApi.emitComplaintsChanged());
    expect(screen.text()).not.toContain('need your reply');
  });
});

describe('Transaction details: complaints', () => {
  async function openRecord(viewer: TransactionViewer, navigation = makeNavigation()) {
    const screen = await render(
      <TransactionDetailsScreen
        navigation={navigation}
        route={{ key: 'TransactionDetails', name: 'TransactionDetails', params: { ref: 'KP-AB12-CD34' } }}
        viewer={viewer}
      />,
      { withShop: false },
    );
    return { navigation, screen };
  }

  test('lists the complaints about it and offers Report a problem', async () => {
    customer.fetchCustomerRecord.mockResolvedValue({
      ...customerEntry,
      canComplain: { kaapy: true, shop: false },
      complaints: [
        { raisedBy: 'customer', ref: 'CP-7XK2-9M4Q', sentTo: 'shop', status: 'open' },
        { raisedBy: 'customer', ref: 'CP-KAAP-0001', sentTo: 'kaapy', status: 'resolved' },
      ],
    });
    const { navigation, screen } = await openRecord('customer');
    const text = screen.text();
    expect(text).toContain('Complaints');
    expect(text).toContain('Sent to Sharma General Store');
    expect(text).toContain('CP-7XK2-9M4Q');

    await screen.press('Sent to Sharma General Store · Open');
    expect(navigation.navigate).toHaveBeenCalledWith('ComplaintDetails', { ref: 'CP-7XK2-9M4Q' });
    await screen.press('Sent to Kaapy · Solved');
    expect(navigation.navigate).toHaveBeenCalledWith('ComplaintDetails', { ref: 'CP-KAAP-0001' });

    await screen.pressButton('Report a problem');
    expect(navigation.navigate).toHaveBeenCalledWith('ReportProblem', { ref: 'KP-AB12-CD34' });
  });

  test('shop: a customer complaint about its entry shows who sent it; no Report a problem for its own entry', async () => {
    shopFetchRecord.mockResolvedValue({
      ...customerEntry,
      canComplain: { kaapy: false, shop: false },
      complaints: [{ raisedBy: 'customer', ref: 'CP-7XK2-9M4Q', sentTo: 'shop', status: 'in_review' }],
      customer: { id: 'c1', name: 'Ramesh Kumar' },
    });
    const { screen } = await openRecord('shop');
    expect(screen.text()).toContain('From Ramesh Kumar');
    expect(screen.text()).toContain('Being checked');
    expect(screen.findButton('Report a problem')).toBeUndefined();
  });

  test('no complaints and nothing allowed: neither shows', async () => {
    customer.fetchCustomerRecord.mockResolvedValue({ ...customerEntry, canComplain: undefined, complaints: undefined });
    const { screen } = await openRecord('customer');
    expect(screen.text()).toContain('KP-AB12-CD34');
    expect(screen.text()).not.toContain('Complaints');
    expect(screen.findButton('Report a problem')).toBeUndefined();
  });
});

describe('Complaint push (customer app)', () => {
  const navigationRef = createNavigationContainerRef<RootStackParamList>();

  async function renderCustomerApp() {
    firebaseState.configured = true;
    customer.restoreCustomerSession.mockResolvedValue(true);
    customer.fetchCustomerComplaint.mockResolvedValue(complaint());
    return render(
      <NavigationContainer ref={navigationRef}>
        <RootNavigator />
      </NavigationContainer>,
      { withShop: false },
    );
  }

  const push = { complaintRef: 'CP-7XK2-9M4Q', kind: 'complaint', recordRef: 'KP-AB12-CD34', status: 'in_review' };

  test('tapping a complaint push opens that complaint', async () => {
    await renderCustomerApp();
    expect(navigationRef.getCurrentRoute()?.name).toBe('Shops');
    await ReactTestRenderer.act(async () => {
      messagingListeners.opened.forEach((listener) => listener({ data: push }));
    });
    expect(navigationRef.getCurrentRoute()?.name).toBe('ComplaintDetails');
    expect(navigationRef.getCurrentRoute()?.params).toEqual({ ref: 'CP-7XK2-9M4Q' });
    expect(customer.fetchCustomerComplaint).toHaveBeenCalledWith('CP-7XK2-9M4Q');
  });

  test('a complaint push while the app is open shows a toast and refreshes the open complaint', async () => {
    const screen = await renderCustomerApp();
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('ComplaintDetails', { ref: 'CP-7XK2-9M4Q' });
    });
    expect(customer.fetchCustomerComplaint).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => {
      messagingListeners.foreground.forEach((listener) =>
        listener({ data: push, notification: { body: 'Sharma: checking', title: 'Your complaint is being looked at' } }),
      );
    });
    expect(screen.text()).toContain('Your complaint is being looked at');
    expect(customer.fetchCustomerComplaint).toHaveBeenCalledTimes(2);
    expect(navigationRef.getCurrentRoute()?.name).toBe('ComplaintDetails');
  });

  test('a complaint push without a ref is ignored', async () => {
    await renderCustomerApp();
    await ReactTestRenderer.act(async () => {
      messagingListeners.opened.forEach((listener) => listener({ data: { kind: 'complaint' } }));
    });
    expect(navigationRef.getCurrentRoute()?.name).toBe('Shops');
  });
});
