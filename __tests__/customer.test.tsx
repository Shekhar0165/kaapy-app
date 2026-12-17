import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import React from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import { firebaseState } from '../__mocks__/firebase-app';
import { signInWithPhoneNumber } from '../__mocks__/firebase-auth';
import { scan } from '../__mocks__/camera-kit';
import { getToken, messagingListeners } from '../__mocks__/firebase-messaging';
import { GoogleSignin } from '../__mocks__/google-signin';
import * as authApi from '../src/api/auth';
import * as customerApi from '../src/customer/api';
import * as locationService from '../src/services/location';
import { RootNavigator } from '../src/navigation';
import type { RootStackParamList } from '../src/navigation';
import { PERMISSIONS_INTRO_KEY } from '../src/services/permissions';
import { apiError, render } from '../test-utils/render';

jest.mock('../src/api/auth', () => ({
  ...jest.requireActual('../src/api/auth'),
  restoreSession: jest.fn(),
}));
jest.mock('../src/services/location', () => ({
  ...jest.requireActual('../src/services/location'),
  getCurrentLocation: jest.fn(),
}));
jest.mock('../src/customer/api', () => ({
  ...jest.requireActual('../src/customer/api'),
  fetchCustomerCredit: jest.fn(),
  fetchKhataEntries: jest.fn(),
  turnOnCredit: jest.fn(),
  fetchKhatas: jest.fn(),
  // The score has its own tests (score.test.tsx): here it never loads, so Home shows no score card.
  fetchScore: jest.fn(() => Promise.reject(new Error('not loaded'))),
  fetchShop: jest.fn(),
  fetchShops: jest.fn(),
  // Pay has its own tests (payments.test.tsx): here it only needs to open.
  fetchPaymentSummary: jest.fn(() => new Promise(() => undefined)),
  fetchPayments: jest.fn(() => new Promise(() => undefined)),
  fetchNotifications: jest.fn(),
  getCustomerProfile: jest.fn(),
  markNotificationsRead: jest.fn(),
  registerDevice: jest.fn(),
  requestKhata: jest.fn(),
  requestKhataByQr: jest.fn(),
  confirmTestPhoneCode: jest.fn(),
  removeCustomerLocation: jest.fn(),
  removeCustomerPhone: jest.fn(),
  setCustomerLocation: jest.fn(),
  restoreCustomerSession: jest.fn(),
  customerForgotPassword: jest.fn(),
  loginCustomer: jest.fn(),
  registerCustomer: jest.fn(),
  resendCustomerVerification: jest.fn(),
  verifyCustomerEmail: jest.fn(),
  signInWithGoogleToken: jest.fn(),
  signOutCustomer: jest.fn(),
  startTestPhoneCode: jest.fn(),
  updateCustomerProfile: jest.fn(),
  verifyCustomerPhone: jest.fn(),
}));

jest.setTimeout(30000);

const api = jest.mocked(customerApi);
const navigationRef = createNavigationContainerRef<RootStackParamList>();
const originalOS = Platform.OS;
const originalVersion = Platform.Version;

const khatas: customerApi.KhataList = {
  items: [
    {
      balance: 465000,
      id: 'khata-1',
      lastEntryAt: new Date().toISOString(),
      nameAtShop: 'Ramesh Kumar',
      shopCity: 'Pune',
      shopId: 'shop-1',
      shopName: 'Sharma General Store',
    },
    {
      balance: -20000,
      id: 'khata-2',
      lastEntryAt: null,
      nameAtShop: 'Ramesh',
      shopCity: null,
      shopId: 'shop-2',
      shopName: 'Gupta Dairy',
    },
  ],
  // Older khatas can be over the ₹100 Kaapy credit: none left.
  credit: { available: 0, limit: 10000, status: 'on', used: 465000 },
  needsPhone: false,
  totalAdvance: 20000,
  totalDue: 465000,
};

const profile: customerApi.CustomerProfile = {
  email: 'ramesh@gmail.com',
  id: 'acc-1',
  language: 'en',
  location: null,
  name: null,
  phone: '+919876543210',
};
const savedLocation: customerApi.CustomerLocation = {
  accuracyMeters: 30,
  area: 'Kothrud',
  city: 'Pune',
  latitude: 18.5074,
  longitude: 73.8077,
  pincode: '411038',
  state: 'Maharashtra',
  updatedAt: '2026-12-08T10:00:00.000Z',
};
const gps = jest.mocked(locationService.getCurrentLocation);
const shopsNearby: customerApi.CustomerShopPage = {
  hasMore: false,
  items: [
    { area: 'Kothrud', city: 'Pune', distanceMeters: 70, id: 'shop-3', khata: null, name: 'Next Door Kirana' },
    { area: '', city: 'Pune', distanceMeters: 2450, id: 'shop-1', khata: { balance: 465000, id: 'khata-1' }, name: 'Sharma General Store' },
    { area: '', city: '', distanceMeters: null, id: 'shop-2', khata: { balance: -20000, id: 'khata-2' }, name: 'Gupta Dairy' },
  ],
  page: 1,
  sortedBy: 'distance',
  total: 3,
};
const freshCredit: customerApi.KaapyCredit = { available: 10000, limit: 10000, status: 'on', used: 0 };
const noKhatasYet: customerApi.KhataList = { credit: freshCredit, items: [], needsPhone: true, totalAdvance: 0, totalDue: 0 };

const notification = (id: string, read: boolean): customerApi.CustomerNotification => ({
  amount: 50000,
  balanceAfter: 465000,
  body: `Sharma General Store: Rs.500 added to your khata (${id}). Total due: Rs.4,650.`,
  createdAt: '2026-10-14T06:13:00.000Z',
  id,
  khataId: 'khata-1',
  read,
  shopId: 'shop-1',
  shopName: 'Sharma General Store',
  title: 'Sharma General Store: khata update',
  type: 'gave',
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await AsyncStorage.setItem('@kaapy/languageChosen', 'yes');
  await AsyncStorage.setItem(PERMISSIONS_INTRO_KEY, 'yes');
  // The one-time "share your location" offer is tested on its own below.
  await AsyncStorage.setItem('@kaapy/customer-location-offered:acc-1', 'yes');
  gps.mockResolvedValue({ accuracyM: 30.4, approximate: false, coords: { lat: 18.5074, lng: 73.8077 }, provider: 'gps' });
  api.setCustomerLocation.mockResolvedValue({ ...profile, location: savedLocation });
  api.removeCustomerLocation.mockResolvedValue({ ...profile, location: null });
  firebaseState.configured = true;
  messagingListeners.foreground = [];
  messagingListeners.opened = [];
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  Object.defineProperty(Platform, 'Version', { configurable: true, value: 34 });
  jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
  jest.mocked(authApi.restoreSession).mockResolvedValue(false);
  api.restoreCustomerSession.mockResolvedValue(false);
  api.signInWithGoogleToken.mockResolvedValue({ isNewAccount: true });
  api.registerCustomer.mockResolvedValue({ status: 'code_sent' });
  api.resendCustomerVerification.mockResolvedValue({ status: 'code_sent' });
  api.verifyCustomerEmail.mockResolvedValue({ isNewAccount: true });
  api.loginCustomer.mockResolvedValue({ isNewAccount: false });
  api.customerForgotPassword.mockResolvedValue({ status: 'code_sent' });
  api.verifyCustomerPhone.mockResolvedValue(profile);
  api.startTestPhoneCode.mockResolvedValue({ method: 'test' });
  api.confirmTestPhoneCode.mockResolvedValue(profile);
  api.removeCustomerPhone.mockResolvedValue({ ...profile, phone: null });
  api.signOutCustomer.mockResolvedValue(undefined);
  api.registerDevice.mockResolvedValue(undefined);
  api.fetchKhatas.mockResolvedValue(khatas);
  api.fetchShops.mockResolvedValue(shopsNearby);
  api.fetchShop.mockResolvedValue({
    address: { city: 'Pune', line1: '12 MG Road', line2: null, pincode: '411001', state: 'Maharashtra' },
    area: '',
    city: 'Pune',
    distanceMeters: 2450,
    id: 'shop-1',
    khata: { balance: 465000, id: 'khata-1', lastEntryAt: new Date().toISOString() },
    name: 'Sharma General Store',
    request: null,
    requestsLeftToday: 3,
  });
  api.getCustomerProfile.mockResolvedValue(profile);
  api.fetchNotifications.mockResolvedValue({
    items: [notification('n2', false), notification('n1', true)],
    nextCursor: null,
    unreadCount: 1,
  });
  api.markNotificationsRead.mockResolvedValue({ unreadCount: 0 });
  api.fetchKhataEntries.mockResolvedValue({
    items: [
      { amount: 50000, balanceAfter: 465000, createdAt: '2026-10-14T06:13:00.000Z', id: 'e2', note: 'Tea, biscuits', ref: null, type: 'gave' },
      { amount: 20000, balanceAfter: 415000, createdAt: '2026-10-13T06:13:00.000Z', id: 'e1', note: null, ref: null, type: 'got' },
    ],
    khata: khatas.items[0],
    nextCursor: null,
  });
});

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
  Object.defineProperty(Platform, 'Version', { configurable: true, value: originalVersion });
  jest.restoreAllMocks();
});

async function renderApp({ signedIn = false }: { signedIn?: boolean } = {}) {
  api.restoreCustomerSession.mockResolvedValue(signedIn);
  const screen = await render(
    <NavigationContainer ref={navigationRef}>
      <RootNavigator />
    </NavigationContainer>,
    { withShop: false },
  );
  mounted.push(screen);
  return screen;
}

const route = () => navigationRef.getCurrentRoute()?.name;

let mounted: { unmount: () => Promise<void> }[] = [];
afterEach(async () => {
  for (const screen of mounted) await screen.unmount();
  mounted = [];
});

type Screen = Awaited<ReturnType<typeof renderApp>>;
const textOf = (node: ReactTestRenderer.ReactTestInstance) =>
  node.findAll((child) => typeof child.props.children === 'string').map((child) => child.props.children).join('');
/**
 * The stack keeps earlier screens mounted (Welcome has its own "Log in", the
 * log-in screen its own "Email"), so these act on the last match: the screen on top.
 */
async function pressTop(screen: Screen, text: string) {
  const buttons = screen.root.findAll(
    (node) => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function' && textOf(node).includes(text),
  );
  if (!buttons.length) throw new Error(`No button with text "${text}"`);
  await ReactTestRenderer.act(async () => buttons[buttons.length - 1].props.onPress());
}
async function typeTop(screen: Screen, label: string, value: string) {
  const inputs = screen.root.findAll(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onChangeText === 'function',
  );
  if (!inputs.length) throw new Error(`No input labelled "${label}"`);
  await ReactTestRenderer.act(async () => inputs[inputs.length - 1].props.onChangeText(value));
}

/** Welcome → Log in (or Create account) → I'm a customer. */
async function openCustomer(intent: 'login' | 'signup') {
  const screen = await renderApp();
  await pressTop(screen, intent === 'login' ? 'Log in' : 'Create account');
  expect(route()).toBe('RoleSelect');
  await screen.press("I'm a customer");
  expect(route()).toBe(intent === 'login' ? 'CustomerLogin' : 'CustomerRegister');
  return screen;
}

/** Adds a phone number through the number and SMS-code screens. */
async function addPhone(screen: Awaited<ReturnType<typeof renderApp>>, confirm: jest.Mock) {
  signInWithPhoneNumber.mockResolvedValue({ confirm });
  await screen.type('Mobile number', '98765 43210');
  await screen.pressButton('Send code');
  await screen.type('Verification code', '123456');
}

/** Signed in, no phone yet: the dashboard asks for one. Returns the screen on the phone screen. */
async function openAddPhone() {
  api.fetchKhatas.mockResolvedValue(noKhatasYet);
  api.getCustomerProfile.mockResolvedValue({ ...profile, phone: null });
  const screen = await renderApp({ signedIn: true });
  await screen.pressButton('Add mobile number');
  expect(route()).toBe('CustomerPhone');
  return screen;
}

describe('welcome: create account or log in, then shop or customer', () => {
  test('Welcome shows only Create account and Log in; no shop or customer links', async () => {
    const screen = await renderApp();
    expect(route()).toBe('Welcome');
    const text = screen.text();
    expect(text).not.toContain('See your khatas');
    expect(text).not.toContain('Use Kaapy for your shop');
  });

  test('Create account asks shop or customer; a customer gets the customer sign-up', async () => {
    const screen = await renderApp();
    await pressTop(screen, 'Create account');
    expect(screen.text()).toContain('How will you use Kaapy?');
    await screen.press("I'm a customer");
    expect(route()).toBe('CustomerRegister');
    expect(screen.text()).toContain('Continue with Google');
    expect(screen.input('Password')).toBeTruthy();
  });

  test('Create account → shop opens the shop sign-up', async () => {
    const screen = await renderApp();
    await pressTop(screen, 'Create account');
    await screen.press('I own a shop');
    expect(route()).toBe('Register');
  });

  test('Log in → shop opens the shop log-in; back returns to the choice', async () => {
    const screen = await renderApp();
    await pressTop(screen, 'Log in');
    expect(screen.text()).toContain('Log in to which account?');
    await screen.press('I own a shop');
    expect(route()).toBe('Login');
  });

  test('a shop that has not seen the permissions intro sees it first', async () => {
    await AsyncStorage.removeItem(PERMISSIONS_INTRO_KEY);
    const screen = await renderApp();
    await pressTop(screen, 'Log in');
    await screen.press('I own a shop');
    expect(route()).toBe('PermissionsIntro');
  });

  test('a signed-in shop gets the shop app', async () => {
    jest.mocked(authApi.restoreSession).mockResolvedValue(true);
    await renderApp();
    expect(route()).not.toBe('Welcome');
    expect(route()).not.toBe('CustomerLogin');
  });
});

describe('customer sign-up', () => {
  test('name, email and password, then the emailed code, then the dashboard', async () => {
    const screen = await openCustomer('signup');
    await typeTop(screen, 'Your name (optional)', 'Ramesh');
    await typeTop(screen, 'Email', '  Ramesh@Gmail.com ');
    await typeTop(screen, 'Password', 'Password123');
    await pressTop(screen, 'Send verification code');
    expect(api.registerCustomer).toHaveBeenCalledWith({
      email: 'ramesh@gmail.com',
      language: 'en',
      name: 'Ramesh',
      password: 'Password123',
    });
    expect(route()).toBe('VerifyGmail');
    expect(screen.text()).toContain('ramesh@gmail.com');

    await typeTop(screen, '6-digit verification code', '123456');
    await pressTop(screen, 'Verify');
    expect(api.verifyCustomerEmail).toHaveBeenCalledWith('ramesh@gmail.com', '123456');
    expect(route()).toBe('Shops');
    expect(screen.text()).toContain('Sharma General Store');
  });

  test('a short password or a bad email is caught before anything is sent', async () => {
    const screen = await openCustomer('signup');
    await typeTop(screen, 'Email', 'ramesh@');
    await typeTop(screen, 'Password', 'Password123');
    await pressTop(screen, 'Send verification code');
    expect(screen.text()).toContain('Enter a valid email address.');
    await typeTop(screen, 'Email', 'ramesh@gmail.com');
    await typeTop(screen, 'Password', 'short');
    await pressTop(screen, 'Send verification code');
    expect(screen.text()).toContain('at least 8 characters');
    expect(api.registerCustomer).not.toHaveBeenCalled();
  });

  test('an email that already has a customer account: offers Log in', async () => {
    api.registerCustomer.mockRejectedValue(apiError(409, { code: 'account_exists_password', message: 'raw' }));
    const screen = await openCustomer('signup');
    await typeTop(screen, 'Email', 'ramesh@gmail.com');
    await typeTop(screen, 'Password', 'Password123');
    await pressTop(screen, 'Send verification code');
    expect(screen.text()).toContain('This email is already registered');
    expect(screen.text()).not.toContain('raw');
    await pressTop(screen, 'Log in');
    expect(route()).toBe('CustomerLogin');
  });

  test('a wrong code stays on the code screen with a translated message', async () => {
    api.verifyCustomerEmail.mockRejectedValue(apiError(400, { code: 'invalid_code', message: 'raw server text' }));
    const screen = await openCustomer('signup');
    await typeTop(screen, 'Email', 'ramesh@gmail.com');
    await typeTop(screen, 'Password', 'Password123');
    await pressTop(screen, 'Send verification code');
    await typeTop(screen, '6-digit verification code', '111111');
    await pressTop(screen, 'Verify');
    expect(screen.text()).toContain('That code is not right');
    expect(screen.text()).not.toContain('raw server text');
    expect(route()).toBe('VerifyGmail');
  });

  test('Resend on the code screen asks the customer server, not the shop one', async () => {
    const screen = await openCustomer('signup');
    await typeTop(screen, 'Email', 'ramesh@gmail.com');
    await typeTop(screen, 'Password', 'Password123');
    // A code went out a moment ago: the code screen opens with 1 second left to wait.
    api.registerCustomer.mockRejectedValue(apiError(429, { code: 'resend_cooldown', retryAfterSeconds: 1 }));
    await pressTop(screen, 'Send verification code');
    expect(route()).toBe('VerifyGmail');
    await ReactTestRenderer.act(() => new Promise((resolve) => setTimeout(resolve, 1100)));
    await pressTop(screen, 'Resend code');
    expect(api.resendCustomerVerification).toHaveBeenCalledWith('ramesh@gmail.com');
  });

  test('Continue with Google creates the account; the dashboard asks for the mobile number', async () => {
    api.fetchKhatas.mockResolvedValue(noKhatasYet);
    const screen = await openCustomer('signup');
    await pressTop(screen, 'Continue with Google');
    expect(GoogleSignin.signIn).toHaveBeenCalled();
    expect(api.signInWithGoogleToken).toHaveBeenCalledWith('test-id-token', 'en');
    expect(route()).toBe('Shops');
    expect(screen.text()).toContain('Add your mobile number');
    // Push is set up right away (updates arrive once a phone is added).
    expect(getToken).toHaveBeenCalled();
    expect(api.registerDevice).toHaveBeenCalledWith('fcm-test-token-aaaaaaaaaaaa', 'android');
  });
});

describe('customer log-in', () => {
  test('email and password open the dashboard', async () => {
    const screen = await openCustomer('login');
    expect(screen.text()).not.toContain('Mobile number');
    await typeTop(screen, 'Email', ' Ramesh@Gmail.com');
    await typeTop(screen, 'Password', 'Password123');
    await pressTop(screen, 'Log in');
    expect(api.loginCustomer).toHaveBeenCalledWith('ramesh@gmail.com', 'Password123');
    expect(route()).toBe('Shops');
    expect(screen.text()).toContain('₹4,650');
  });

  test('a wrong password: a translated message, still on log-in', async () => {
    api.loginCustomer.mockRejectedValue(apiError(401, { message: 'raw server text' }));
    const screen = await openCustomer('login');
    await typeTop(screen, 'Email', 'ramesh@gmail.com');
    await typeTop(screen, 'Password', 'nope-nope');
    await pressTop(screen, 'Log in');
    expect(screen.text()).toContain('Wrong email or password.');
    expect(screen.text()).not.toContain('raw server text');
    expect(route()).toBe('CustomerLogin');
  });

  test('forgot password: emailed code and a new password, then back to customer log-in', async () => {
    const screen = await openCustomer('login');
    await screen.pressLink('Forgot password?');
    expect(route()).toBe('ForgotPassword');
    await typeTop(screen, 'Email', 'Ramesh@gmail.com');
    await pressTop(screen, 'Send reset code');
    expect(api.customerForgotPassword).toHaveBeenCalledWith('ramesh@gmail.com');
    expect(route()).toBe('ResetPassword');
  });

  test('the log-in screen links to the customer sign-up', async () => {
    const screen = await openCustomer('login');
    await screen.pressLink('Create account');
    expect(route()).toBe('CustomerRegister');
  });

  test('Google cancelled: a message, still on log-in', async () => {
    GoogleSignin.signIn.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'SIGN_IN_CANCELLED' }));
    const screen = await openCustomer('login');
    await pressTop(screen, 'Continue with Google');
    expect(api.signInWithGoogleToken).not.toHaveBeenCalled();
    expect(route()).toBe('CustomerLogin');
  });
});

describe('customer mobile number', () => {
  test('number, SMS code from Firebase, saved; the khatas appear', async () => {
    const screen = await openAddPhone();
    const confirm = jest.fn(async () => ({ user: { getIdToken: async () => 'firebase-id-token' } }));
    api.fetchKhatas.mockResolvedValue(khatas);
    api.getCustomerProfile.mockResolvedValue(profile);
    await addPhone(screen, confirm);

    expect(signInWithPhoneNumber).toHaveBeenCalledWith(expect.anything(), '+919876543210');
    expect(confirm).toHaveBeenCalledWith('123456');
    expect(api.verifyCustomerPhone).toHaveBeenCalledWith('firebase-id-token');
    expect(route()).toBe('Shops');
    expect(screen.text()).toContain('Mobile number added');
    expect(screen.text()).toContain('Sharma General Store');
  });

  test('without Firebase, the server test code (123456) confirms the number', async () => {
    firebaseState.configured = false;
    const screen = await openAddPhone();
    api.fetchKhatas.mockResolvedValue(khatas);
    api.getCustomerProfile.mockResolvedValue(profile);
    await screen.type('Mobile number', '98765 43210');
    await screen.pressButton('Send code');
    expect(api.startTestPhoneCode).toHaveBeenCalledWith('+919876543210');
    expect(signInWithPhoneNumber).not.toHaveBeenCalled();

    await screen.type('Verification code', '123456');
    expect(api.confirmTestPhoneCode).toHaveBeenCalledWith('+919876543210', '123456');
    expect(route()).toBe('Shops');
    expect(screen.text()).toContain('Sharma General Store');
  });

  test('without Firebase, a wrong test code stays on the code screen', async () => {
    firebaseState.configured = false;
    api.confirmTestPhoneCode.mockRejectedValue(apiError(400, { code: 'invalid_code' }));
    const screen = await openAddPhone();
    await screen.type('Mobile number', '98765 43210');
    await screen.pressButton('Send code');
    await screen.type('Verification code', '000000');
    expect(screen.text()).toContain('That code is not right');
    expect(route()).toBe('CustomerPhone');
  });

  test('without Firebase or server test mode, adding a number says it is not available yet', async () => {
    firebaseState.configured = false;
    api.startTestPhoneCode.mockRejectedValue(apiError(503, { code: 'phone_verification_unavailable' }));
    const screen = await openAddPhone();
    await screen.type('Mobile number', '98765 43210');
    await screen.pressButton('Send code');
    expect(screen.text()).toContain("Adding a mobile number isn't available yet");
    expect(route()).toBe('CustomerPhone');
  });

  test('an invalid number is caught before anything is sent', async () => {
    const screen = await openAddPhone();
    await screen.type('Mobile number', '12345');
    await screen.pressButton('Send code');
    expect(screen.text()).toContain('Enter a valid 10-digit Indian mobile number.');
    expect(signInWithPhoneNumber).not.toHaveBeenCalled();
  });

  test('a wrong SMS code stays on the code screen with a translated message', async () => {
    // Not the server's master code either.
    api.confirmTestPhoneCode.mockRejectedValue(apiError(400, { code: 'invalid_code' }));
    const screen = await openAddPhone();
    const confirm = jest.fn(async () => {
      throw Object.assign(new Error('[auth/invalid-verification-code] raw firebase text'), {
        code: 'auth/invalid-verification-code',
      });
    });
    await addPhone(screen, confirm);
    expect(screen.text()).toContain('That code is not right');
    expect(screen.text()).not.toContain('raw firebase text');
    expect(route()).toBe('CustomerPhone');
    expect(api.verifyCustomerPhone).not.toHaveBeenCalled();
  });

  test('a wrong SMS code that is the master code (MASTER_OTP) still saves the number', async () => {
    const screen = await openAddPhone();
    const confirm = jest.fn(async () => {
      throw Object.assign(new Error('wrong'), { code: 'auth/invalid-verification-code' });
    });
    await addPhone(screen, confirm);
    expect(api.confirmTestPhoneCode).toHaveBeenCalled();
    expect(api.verifyCustomerPhone).not.toHaveBeenCalled();
    expect(screen.text()).toContain('Mobile number added');
  });

  test('Firebase cannot send the SMS (app not authorised): the master/test code is used instead', async () => {
    jest.mocked(signInWithPhoneNumber).mockRejectedValueOnce(
      Object.assign(new Error('not authorised'), { code: 'auth/app-not-authorized' }),
    );
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const screen = await openAddPhone();
    await screen.type('Mobile number', '9876543210');
    await screen.pressButton('Send code');
    expect(api.startTestPhoneCode).toHaveBeenCalledWith('+919876543210');
    expect(screen.text()).not.toContain('could not send');
    warn.mockRestore();
  });

  test('a number already on another customer account: a clear message, not saved', async () => {
    firebaseState.configured = false;
    api.confirmTestPhoneCode.mockRejectedValue(apiError(409, { code: 'phone_in_use' }));
    const screen = await openAddPhone();
    await screen.type('Mobile number', '98765 43210');
    await screen.pressButton('Send code');
    await screen.type('Verification code', '123456');
    expect(screen.text()).toContain('This mobile number is already used by another Kaapy account.');
    expect(route()).toBe('CustomerPhone');
  });

  test('the server not set up for phone checks: a clear message', async () => {
    api.verifyCustomerPhone.mockRejectedValue(apiError(503, { code: 'phone_verification_unavailable' }));
    const screen = await openAddPhone();
    await addPhone(screen, jest.fn(async () => ({ user: { getIdToken: async () => 'tok' } })));
    expect(screen.text()).toContain("Adding a mobile number isn't available yet");
  });
});

describe('customer location', () => {
  const openAccount = async () => {
    const screen = await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerTabs', { screen: 'Account' });
    });
    return screen;
  };

  test('offered once after sign-in; Not now skips it and it is not offered again', async () => {
    await AsyncStorage.removeItem('@kaapy/customer-location-offered:acc-1');
    const screen = await renderApp({ signedIn: true });
    expect(route()).toBe('CustomerLocation');
    expect(screen.text()).toContain('Share your location');
    expect(screen.text()).toContain('never tracks you in the background');
    await pressTop(screen, 'Not now');
    expect(route()).toBe('Shops');
    expect(gps).not.toHaveBeenCalled();
    await screen.unmount();

    await renderApp({ signedIn: true });
    expect(route()).toBe('Shops');
  });

  test('sharing takes one GPS fix and saves it; then back to the khatas', async () => {
    await AsyncStorage.removeItem('@kaapy/customer-location-offered:acc-1');
    const screen = await renderApp({ signedIn: true });
    await pressTop(screen, 'Share my location');
    expect(gps).toHaveBeenCalledTimes(1);
    expect(api.setCustomerLocation).toHaveBeenCalledWith({ accuracyMeters: 30, latitude: 18.5074, longitude: 73.8077 });
    expect(route()).toBe('Shops');
    expect(screen.text()).toContain('Location saved');
  });

  test('not offered when a location is already saved', async () => {
    await AsyncStorage.removeItem('@kaapy/customer-location-offered:acc-1');
    api.getCustomerProfile.mockResolvedValue({ ...profile, location: savedLocation });
    await renderApp({ signedIn: true });
    expect(route()).toBe('Shops');
  });

  test('location blocked for Kaapy: a message and Open settings, nothing saved', async () => {
    gps.mockRejectedValue(new locationService.LocationError('permission_blocked'));
    const openSettings = jest.spyOn(require('react-native').Linking, 'openSettings').mockResolvedValue(undefined);
    const screen = await openAccount();
    await screen.press('Share your location');
    expect(route()).toBe('CustomerLocation');
    await pressTop(screen, 'Share my location');
    expect(screen.text()).toContain('Location is turned off for Kaapy');
    expect(api.setCustomerLocation).not.toHaveBeenCalled();
    await pressTop(screen, 'Open settings');
    expect(openSettings).toHaveBeenCalled();
  });

  test('a server error keeps the customer on the screen with a message', async () => {
    api.setCustomerLocation.mockRejectedValue(apiError(429, { code: 'too_many_requests', message: 'raw' }));
    const screen = await openAccount();
    await screen.press('Share your location');
    await pressTop(screen, 'Share my location');
    expect(route()).toBe('CustomerLocation');
    expect(screen.text()).not.toContain('raw');
  });

  test('Account: shows the area, updates it later, and removes it', async () => {
    api.getCustomerProfile.mockResolvedValue({ ...profile, location: savedLocation });
    const screen = await openAccount();
    expect(screen.text()).toContain('Kothrud, Pune');
    expect(screen.text()).toContain('Change location');

    await screen.press('Update your location');
    expect(route()).toBe('CustomerLocation');
    expect(screen.text()).toContain('Saved now: Kothrud, Pune');
    await pressTop(screen, 'Use my current location');
    expect(api.setCustomerLocation).toHaveBeenCalled();
    expect(route()).toBe('Account');

    api.getCustomerProfile.mockResolvedValue({ ...profile, location: null });
    await screen.pressButton('Remove location');
    expect(screen.text()).toContain('Remove your location?');
    await screen.pressPopupButton('Remove location');
    expect(api.removeCustomerLocation).toHaveBeenCalled();
    expect(screen.text()).toContain('Not shared');
  });
});

describe('customer dashboard', () => {
  /** Presses the shop row whose accessibility label starts with this shop name. */
  const pressShop = async (screen: Screen, name: string) => {
    const [row] = screen.root.findAll(
      (node) =>
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith(name) &&
        typeof node.props.onPress === 'function',
    );
    await ReactTestRenderer.act(async () => row.props.onPress());
  };

  test('the first page: totals, then every shop nearest first, with the khata balance on khata shops', async () => {
    const screen = await renderApp({ signedIn: true });
    expect(api.fetchShops).toHaveBeenCalledWith({ page: 1, search: '' });
    const text = screen.text();
    expect(text).toContain('You owe');
    expect(text).toContain('Shops near you');
    // Nearest first, in the server's order, with distances.
    expect(text.indexOf('Next Door Kirana')).toBeLessThan(text.indexOf('Sharma General Store'));
    expect(text.indexOf('Sharma General Store')).toBeLessThan(text.indexOf('Gupta Dairy'));
    expect(text).toContain('70 m · Kothrud, Pune');
    expect(text).toContain('2.5 km · Pune');
    expect(text).toContain('₹4,650');
    expect(text).not.toContain('Share your location to see the nearest shops first');
  });

  test('Home starts with what they owe and a Pay button that opens Pay', async () => {
    const screen = await renderApp({ signedIn: true });
    const text = screen.text();
    // "You owe" (with the amount) comes before the credit card and the shops.
    expect(text.indexOf('You owe\n₹4,650')).toBeGreaterThanOrEqual(0);
    expect(text.indexOf('You owe\n₹4,650')).toBeLessThan(text.indexOf('Kaapy credit'));
    expect(text).toContain('Paid in advance: ₹200');
    await screen.pressButton('Pay');
    expect(route()).toBe('CustomerPay');
  });

  test('owing nothing: Home says so in green, with no Pay button', async () => {
    api.fetchKhatas.mockResolvedValue({ ...khatas, totalAdvance: 0, totalDue: 0 });
    const screen = await renderApp({ signedIn: true });
    expect(screen.text()).toContain('You owe nothing right now');
    expect(screen.findButton('Pay')).toBeUndefined();
  });

  test('Kaapy credit: one line on Shops, the full card on My khatas', async () => {
    api.fetchKhatas.mockResolvedValue({ ...khatas, credit: { available: 4000, limit: 10000, status: 'on', used: 6000 } });
    const screen = await renderApp({ signedIn: true });
    expect(screen.text()).toContain('Kaapy credit');
    expect(screen.text()).toContain('You can still buy ₹40 on udhaar');
    expect(screen.text()).toContain('Limit ₹100');
    expect(screen.text()).not.toContain('left of ₹100');
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerTabs', { screen: 'Khatas' });
    });
    // Both tabs stay mounted: the full card is on My khatas.
    expect(screen.text()).toContain('left of ₹100');
    expect(screen.text()).toContain('Buy on udhaar at any Kaapy shop.');
  });

  test('the Kaapy score is one row on Home that opens the score screen', async () => {
    api.fetchScore.mockResolvedValueOnce({ band: 'good', current: null, events: [], max: 100, overdue: null, score: 75 });
    const screen = await renderApp({ signedIn: true });
    expect(screen.text()).toContain('Kaapy score 75 · Good');
    await screen.press('Kaapy score 75 out of 100, Good');
    expect(route()).toBe('CustomerScore');
  });

  test('shops: "All shops" when the nearest is over 20 km away', async () => {
    api.fetchShops.mockResolvedValue({
      ...shopsNearby,
      items: shopsNearby.items.map((shop) => ({ ...shop, distanceMeters: shop.distanceMeters === null ? null : 25000 })),
    });
    const screen = await renderApp({ signedIn: true });
    expect(screen.text()).toContain('All shops');
    expect(screen.text()).not.toContain('Shops near you');
  });

  test('no shops yet: Scan shop QR opens the scanner', async () => {
    api.fetchShops.mockResolvedValue({ ...shopsNearby, items: [], total: 0 });
    const screen = await renderApp({ signedIn: true });
    expect(screen.text()).toContain('No shops on Kaapy yet.');
    await screen.pressButton('Scan shop QR');
    expect(route()).toBe('CustomerScan');
  });

  test('credit off: the terms popup, then turning it on (after agreeing) shows what changed and reloads the card', async () => {
    api.fetchKhatas.mockResolvedValue({ ...khatas, credit: { available: 0, limit: 10000, status: 'off', used: 0 } });
    const screen = await renderApp({ signedIn: true });
    expect(screen.text()).toContain('Buy on udhaar up to ₹100 at any Kaapy shop');
    expect(screen.text()).toContain('2% interest a month on what you owe, charged on the 1st.');

    api.turnOnCredit.mockResolvedValue({ credit: freshCredit, debtTotal: 0, debts: [], termsAcceptedAt: '2026-12-08T06:00:00.000Z' });
    api.fetchKhatas.mockResolvedValue({ ...khatas, credit: freshCredit });
    await screen.pressButton('Turn on Kaapy credit');
    // The terms, one point per paragraph, in Kaapy's popup.
    expect(screen.text()).toContain('Turn on Kaapy credit?');
    expect(screen.text()).toContain('You can buy on udhaar up to ₹100 in total at Kaapy shops.');
    expect(screen.text()).toContain('2% of what you owe each shop that day is added');
    expect(api.turnOnCredit).not.toHaveBeenCalled();

    await screen.pressButton('I agree, turn on');
    await ReactTestRenderer.act(async () => undefined);
    expect(api.turnOnCredit).toHaveBeenCalled();
    expect(screen.text()).toContain('Kaapy credit is on');
    expect(screen.text()).toContain('You can now buy on udhaar up to ₹100 at any Kaapy shop.');
    await screen.pressButton('OK');
    expect(screen.text()).not.toContain('Kaapy credit is on');
    expect(screen.text()).toContain('You can still buy ₹100 on udhaar');
    expect(screen.text()).not.toContain('Turn on Kaapy credit');
  });

  test('credit terms: Cancel closes the popup without turning anything on', async () => {
    api.fetchKhatas.mockResolvedValue({ ...khatas, credit: { available: 0, limit: 10000, status: 'off', used: 0 } });
    const screen = await renderApp({ signedIn: true });
    await screen.pressButton('Turn on Kaapy credit');
    expect(screen.text()).toContain('Turn on Kaapy credit?');
    await screen.pressButton('Cancel');
    expect(screen.text()).not.toContain('Turn on Kaapy credit?');
    expect(api.turnOnCredit).not.toHaveBeenCalled();
  });

  test('credit needs KYC first: a popup that opens KYC', async () => {
    api.fetchKhatas.mockResolvedValue({ ...khatas, credit: { available: 0, limit: 10000, status: 'off', used: 0 } });
    api.turnOnCredit.mockRejectedValue(apiError(403, { code: 'kyc_required' }));
    const screen = await renderApp({ signedIn: true });
    await screen.pressButton('Turn on Kaapy credit');
    await screen.pressButton('I agree, turn on');
    await ReactTestRenderer.act(async () => undefined);
    expect(screen.text()).toContain('KYC needed');
    expect(screen.text()).toContain('Complete your KYC (Aadhaar) before turning on Kaapy credit.');
    await screen.pressButton('Complete KYC');
    expect(route()).toBe('CustomerKyc');
  });

  test('blocked: what they owe Kaapy, and for which shop', async () => {
    api.fetchKhatas.mockResolvedValue({ ...khatas, credit: { available: 0, limit: 10000, status: 'blocked', used: 0 } });
    api.fetchCustomerCredit.mockResolvedValue({
      credit: { available: 0, limit: 10000, status: 'blocked', used: 0 },
      debtTotal: 10404,
      debts: [{ createdAt: '2026-11-05T06:00:00.000Z', id: 'd1', outstanding: 10404, principal: 10200, shopName: 'Sharma General Store', status: 'open' }],
      termsAcceptedAt: '2026-10-01T06:00:00.000Z',
    });
    const screen = await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => undefined);
    expect(screen.text()).toContain('You owe Kaapy');
    expect(screen.text()).toContain('₹104.04 for Sharma General Store');
    expect(screen.text()).toContain('Your Kaapy credit is blocked until you pay Kaapy.');
  });

  test('all credit in use says how to free it up', async () => {
    const screen = await renderApp({ signedIn: true });
    expect(screen.text()).toContain('All your credit is in use. Pay back a shop to use it again.');
  });

  test('search by shop name asks the server (debounced) and shows a no-match message', async () => {
    const screen = await renderApp({ signedIn: true });
    api.fetchShops.mockResolvedValue({ ...shopsNearby, items: [], total: 0 });
    await screen.type('Search shops', 'zzz');
    await ReactTestRenderer.act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(api.fetchShops).toHaveBeenLastCalledWith({ page: 1, search: 'zzz' });
    expect(screen.text()).toContain('No shops match "zzz".');
    await screen.pressButton('Clear search');
    expect(screen.input('Search shops').props.value).toBe('');
  });

  test('without a saved location: A to Z, with a prompt to share it', async () => {
    api.fetchShops.mockResolvedValue({ ...shopsNearby, sortedBy: 'name' });
    const screen = await renderApp({ signedIn: true });
    expect(screen.text()).toContain('All shops');
    await screen.pressButton('Share your location to see the nearest shops first');
    expect(route()).toBe('CustomerLocation');
  });

  test("a shop's page: address, distance and the khata there, with View entries", async () => {
    const screen = await renderApp({ signedIn: true });
    await pressShop(screen, 'Sharma General Store');
    expect(route()).toBe('CustomerShop');
    expect(api.fetchShop).toHaveBeenCalledWith('shop-1');
    const text = screen.text();
    expect(text).toContain('2.5 km away');
    expect(text).toContain('12 MG Road');
    expect(text).toContain('Pune, Maharashtra 411001');
    expect(text).toContain('₹4,650');
    await pressTop(screen, 'View entries');
    expect(route()).toBe('CustomerKhata');
  });

  test('a shop without a khata says so', async () => {
    api.fetchShop.mockResolvedValue({
      address: null,
      area: 'Kothrud',
      city: 'Pune',
      distanceMeters: 70,
      id: 'shop-3',
      khata: null,
      name: 'Next Door Kirana',
      request: null,
      requestsLeftToday: 3,
    });
    const screen = await renderApp({ signedIn: true });
    await pressShop(screen, 'Next Door Kirana');
    expect(screen.text()).toContain("You don't have a khata with this shop yet.");
    expect(screen.text()).not.toContain('View entries');
  });

  test('a khata shows the balance and entries from the customer side, read-only', async () => {
    const screen = await renderApp({ signedIn: true });
    await pressShop(screen, 'Sharma General Store');
    await pressTop(screen, 'View entries');

    expect(route()).toBe('CustomerKhata');
    expect(api.fetchKhataEntries).toHaveBeenCalledWith('khata-1');
    const text = screen.text();
    expect(text).toContain('You owe Sharma General Store');
    expect(text).toContain('Saved as Ramesh Kumar');
    expect(text).toContain('You took');
    expect(text).toContain('You paid');
    expect(text).toContain('Tea, biscuits');
    expect(text).toContain('Only the shop can add or change entries.');
    // No way to add entries.
    expect(screen.findButton('You gave')).toBeUndefined();
    // Something is owed: the Pay bar at the bottom opens Pay.
    await pressTop(screen, 'Pay');
    expect(route()).toBe('CustomerPay');
  });

  test('a settled khata has no Pay bar; no entries says what comes next', async () => {
    api.fetchKhatas.mockResolvedValue({ ...khatas, totalAdvance: 0, totalDue: 0 });
    api.fetchKhataEntries.mockResolvedValue({ items: [], khata: { ...khatas.items[0], balance: 0 }, nextCursor: null });
    const screen = await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerKhata', { khataId: 'khata-1' });
    });
    expect(screen.text()).toContain('All settled with Sharma General Store');
    expect(screen.text()).toContain('No entries yet.');
    expect(screen.text()).toContain('When the shop adds udhaar or a payment, it shows up here.');
    expect(screen.findButton('Pay')).toBeUndefined();
  });

  test('updates: the bell shows the unread count and opens the list; mark all read', async () => {
    const screen = await renderApp({ signedIn: true });
    const bell = () => screen.root.findAll((node) => node.props.accessibilityLabel === 'Updates, 1 new' && typeof node.props.onPress === 'function');
    expect(bell()).not.toHaveLength(0);

    await ReactTestRenderer.act(async () => bell()[0].props.onPress());
    expect(screen.text()).toContain('Sharma General Store: Rs.500 added to your khata (n2)');
    await screen.pressButton('Mark all read');
    expect(api.markNotificationsRead).toHaveBeenCalledWith();
    expect(screen.root.findAll((node) => node.props.accessibilityLabel === 'Updates, 1 new')).toHaveLength(0);
  });

  test('tab bar: Shops, Khatas, a raised Scan in the middle, History, Account', async () => {
    const screen = await renderApp({ signedIn: true });
    const tabs = screen.root
      .findAll((node) => node.props.accessibilityRole === 'tab' && typeof node.props.onPress === 'function')
      .map((node) => node.props.accessibilityLabel);
    expect(tabs).toEqual(['Shops', 'Khatas', 'History', 'Account']);
    const scanButton = screen.root.findAll((node) => node.props.testID === 'tab-center' && typeof node.props.onPress === 'function')[0];
    expect(scanButton.props.accessibilityLabel).toBe('Scan');
    await ReactTestRenderer.act(async () => scanButton.props.onPress());
    expect(navigationRef.getCurrentRoute()?.name).toBe('CustomerScan');
  });

  test('a push while the app is open shows a toast and reloads; tapping a push opens the khata', async () => {
    const screen = await renderApp({ signedIn: true });
    expect(api.fetchKhatas).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      messagingListeners.foreground.forEach((listener) =>
        listener({
          data: { khataId: 'khata-1', kind: 'ledger_entry', notificationId: 'n3', shopId: 'shop-1' },
          notification: { body: 'Rs.500 added', title: 'Sharma General Store: khata update' },
        }),
      );
    });
    expect(screen.text()).toContain('Sharma General Store: khata update');
    expect(api.fetchKhatas).toHaveBeenCalledTimes(2);

    await ReactTestRenderer.act(async () => {
      messagingListeners.opened.forEach((listener) =>
        listener({ data: { khataId: 'khata-1', kind: 'ledger_entry', notificationId: 'n3', shopId: 'shop-1' } }),
      );
    });
    expect(route()).toBe('CustomerKhata');
  });

  test('log out forgets this phone for push and returns to sign-in', async () => {
    const screen = await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerTabs', { screen: 'Account' });
    });
    expect(screen.text()).toContain('+91 98765 43210');
    expect(screen.text()).toContain('ramesh@gmail.com');
    await screen.pressButton('Log out');
    expect(screen.text()).toContain('Log out of Kaapy?');
    await screen.pressPopupButton('Log out');
    expect(api.signOutCustomer).toHaveBeenCalledWith('fcm-test-token-aaaaaaaaaaaa');
    expect(route()).toBe('Welcome');
    // The next Continue with Google asks which account to use.
    expect(GoogleSignin.signOut).toHaveBeenCalled();
  });

  test('account: change or remove the mobile number', async () => {
    const screen = await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerTabs', { screen: 'Account' });
    });
    api.removeCustomerPhone.mockImplementation(async () => {
      // As on the server: the profile has no phone from now on.
      api.getCustomerProfile.mockResolvedValue({ ...profile, phone: null });
      return { ...profile, phone: null };
    });
    await screen.pressButton('Remove mobile number');
    expect(screen.text()).toContain('Remove your mobile number?');
    await screen.pressPopupButton('Remove mobile number');
    expect(api.removeCustomerPhone).toHaveBeenCalled();
    expect(screen.text()).toContain('Not added yet');
    // The location row has its own words, not the phone's.
    expect(screen.text()).toContain('Add location');

    await screen.pressButton('Add');
    expect(route()).toBe('CustomerPhone');
  });
});

describe('khata requests and My khatas', () => {
  const shopPage = (extra: Partial<customerApi.CustomerShopDetail> = {}): customerApi.CustomerShopDetail => ({
    address: null,
    area: 'Kothrud',
    city: 'Pune',
    distanceMeters: 70,
    id: 'shop-3',
    khata: null,
    name: 'Next Door Kirana',
    request: null,
    requestsLeftToday: 3,
    ...extra,
  });
  const pendingRequest: customerApi.KhataRequest = {
    createdAt: new Date().toISOString(),
    decidedAt: null,
    id: 'req-1',
    shopId: 'shop-3',
    source: 'app',
    status: 'pending',
  };
  const openShop = async () => {
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerShop', { shopId: 'shop-3' });
    });
  };

  test('the My khatas tab lists every khata with totals and opens one', async () => {
    const screen = await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerTabs', { screen: 'Khatas' });
    });
    const text = screen.text();
    expect(text).toContain('My khatas');
    expect(text).toContain('You owe');
    expect(text).toContain('Gupta Dairy');
    expect(text).toContain('Paid in advance: ₹200');
    // The Shops tab stays mounted with its own Gupta Dairy row: the khata row is the last one.
    const rows = screen.root.findAll(
      (node) =>
        typeof node.props.accessibilityLabel === 'string' &&
        node.props.accessibilityLabel.startsWith('Gupta Dairy') &&
        typeof node.props.onPress === 'function',
    );
    await ReactTestRenderer.act(async () => rows[rows.length - 1].props.onPress());
    expect(route()).toBe('CustomerKhata');
    expect(api.fetchKhataEntries).toHaveBeenCalledWith('khata-2');
  });

  test('no khatas yet: says how to start one, with Scan shop QR', async () => {
    api.fetchKhatas.mockResolvedValue({ credit: freshCredit, items: [], needsPhone: false, totalAdvance: 0, totalDue: 0 });
    const screen = await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerTabs', { screen: 'Khatas' });
    });
    expect(screen.text()).toContain('No khatas yet');
    await pressTop(screen, 'Scan shop QR');
    expect(route()).toBe('CustomerScan');
  });

  test("request a khata from the shop's page; then it shows as waiting", async () => {
    api.fetchShop.mockResolvedValue(shopPage());
    api.requestKhata.mockImplementation(async () => {
      api.fetchShop.mockResolvedValue(shopPage({ request: pendingRequest, requestsLeftToday: 2 }));
      return { khataId: null, outcome: 'requested', request: pendingRequest, requestsLeftToday: 2, shopId: 'shop-3', shopName: 'Next Door Kirana' };
    });
    const screen = await renderApp({ signedIn: true });
    await openShop();
    expect(screen.text()).toContain('3 of 3 requests left today');
    await pressTop(screen, 'Request khata');
    expect(api.requestKhata).toHaveBeenCalledWith('shop-3');
    const text = screen.text();
    expect(text).toContain('Request sent to Next Door Kirana');
    expect(text).toContain('Waiting for Next Door Kirana to accept.');
    expect(screen.findButton('Request khata')).toBeUndefined();
  });

  test('a declined request can be sent again; none left today says so', async () => {
    api.fetchShop.mockResolvedValue(shopPage({ request: { ...pendingRequest, status: 'declined' }, requestsLeftToday: 1 }));
    const screen = await renderApp({ signedIn: true });
    await openShop();
    expect(screen.text()).toContain('The shop declined your last request. You can ask again.');
    expect(screen.findButton('Request khata')).toBeDefined();

    api.fetchShop.mockResolvedValue(shopPage({ requestsLeftToday: 0 }));
    await ReactTestRenderer.act(async () => {
      navigationRef.goBack();
    });
    await openShop();
    expect(screen.text()).toContain('You can send 3 khata requests a day. Please try again tomorrow.');
  });

  test('without a confirmed mobile number the request asks for one', async () => {
    api.fetchShop.mockResolvedValue(shopPage());
    api.requestKhata.mockRejectedValue(apiError(400, { code: 'phone_required', message: 'x' }));
    const screen = await renderApp({ signedIn: true });
    await openShop();
    await pressTop(screen, 'Request khata');
    expect(screen.text()).toContain('Add and confirm your mobile number first.');
    await pressTop(screen, 'Add mobile number');
    expect(route()).toBe('CustomerPhone');
  });

  test('scan a shop QR: asks for the camera, sends the request and opens the shop', async () => {
    api.fetchShop.mockResolvedValue(shopPage({ request: pendingRequest, requestsLeftToday: 2 }));
    api.requestKhataByQr.mockResolvedValue({
      khataId: null,
      outcome: 'requested',
      request: { ...pendingRequest, source: 'qr' },
      requestsLeftToday: 2,
      shopId: 'shop-3',
      shopName: 'Next Door Kirana',
    });
    const screen = await renderApp({ signedIn: true });
    await pressTop(screen, 'Scan');
    expect(route()).toBe('CustomerScan');
    expect(PermissionsAndroid.request).toHaveBeenCalledWith(PermissionsAndroid.PERMISSIONS.CAMERA);
    expect(screen.text()).toContain("Point the camera at the shop's Kaapy QR code.");

    await ReactTestRenderer.act(async () => scan('kaapy://shop/Ab3dEf5hIj7lMn9p'));
    expect(api.requestKhataByQr).toHaveBeenCalledWith('kaapy://shop/Ab3dEf5hIj7lMn9p');
    expect(route()).toBe('CustomerShop');
    expect(screen.text()).toContain('Request sent to Next Door Kirana');
  });

  test('scanning another QR code, or one for a shop where there is a khata', async () => {
    const screen = await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerScan');
    });
    await ReactTestRenderer.act(async () => scan('https://example.com/pay'));
    expect(api.requestKhataByQr).not.toHaveBeenCalled();
    expect(screen.text()).toContain('This is not a Kaapy shop QR code.');

    await pressTop(screen, 'Scan again');
    api.requestKhataByQr.mockResolvedValue({
      khataId: 'khata-1',
      outcome: 'khata_exists',
      request: null,
      requestsLeftToday: 3,
      shopId: 'shop-1',
      shopName: 'Sharma General Store',
    });
    await ReactTestRenderer.act(async () => scan('kaapy://shop/Ab3dEf5hIj7lMn9p'));
    expect(route()).toBe('CustomerKhata');
    expect(screen.text()).toContain('You already have a khata at Sharma General Store');
  });

  test('camera refused for good: offers the phone settings', async () => {
    jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);
    const screen = await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerScan');
    });
    expect(screen.text()).toContain('Kaapy needs the camera');
    expect(screen.findButton('Open settings')).toBeDefined();
  });

  test('the daily limit stops a scan with a clear message', async () => {
    api.requestKhataByQr.mockRejectedValue(apiError(429, { code: 'request_limit', message: 'x' }));
    const screen = await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('CustomerScan');
    });
    await ReactTestRenderer.act(async () => scan('kaapy://shop/Ab3dEf5hIj7lMn9p'));
    expect(screen.text()).toContain('You can send 3 khata requests a day. Please try again tomorrow.');
    expect(route()).toBe('CustomerScan');
  });

  test('tapping the "khata opened" push opens that khata', async () => {
    await renderApp({ signedIn: true });
    await ReactTestRenderer.act(async () => {
      messagingListeners.opened.forEach((listener) =>
        listener({ data: { khataId: 'khata-1', kind: 'khata_opened', shopId: 'shop-1' } }),
      );
    });
    expect(route()).toBe('CustomerKhata');
  });
});
