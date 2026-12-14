import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import React from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import * as nitroGeolocation from 'react-native-nitro-geolocation';
import ReactTestRenderer from 'react-test-renderer';

import * as authApi from '../src/api/auth';
import * as customersApi from '../src/api/customers';
import * as shopApi from '../src/api/shop';
import type { Shop } from '../src/api/shop';
import { useAuth } from '../src/auth';
import { RootNavigator } from '../src/navigation';
import type { RootStackParamList } from '../src/navigation';
import { PermissionsIntroScreen } from '../src/screens/PermissionsIntroScreen';
import * as googleApi from '../src/services/api';
import { PERMISSIONS_INTRO_KEY } from '../src/services/permissions';
import { t } from '../src/i18n';
import { apiError, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/auth', () => ({
  ...jest.requireActual('../src/api/auth'),
  restoreSession: jest.fn(),
  verifyGmail: jest.fn(),
}));
jest.mock('../src/services/api', () => ({ loginWithGoogle: jest.fn() }));
jest.mock('../src/api/khataRequests', () => ({
  ...jest.requireActual('../src/api/khataRequests'),
  fetchKhataRequests: jest.fn(() => Promise.resolve({ items: [], pendingCount: 0 })),
}));
jest.mock('../src/api/customers', () => ({
  ...jest.requireActual('../src/api/customers'),
  fetchCustomers: jest.fn(),
  getCachedCustomer: jest.fn(() => undefined),
}));

jest.setTimeout(30000);

const P = PermissionsAndroid.PERMISSIONS;
const geolocation = jest.mocked(nitroGeolocation);

/** Lets the slow (shown) system boxes answer. */
const waitForDialog = () =>
  ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setTimeout(resolve, 650));
  });
const originalOS = Platform.OS;
const originalVersion = Platform.Version;
const setOS = (os: string, version: number | string = 34) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
  Object.defineProperty(Platform, 'Version', {
    configurable: true,
    value: version,
  });
};

const shopWithoutAddress: Shop = {
  address: null,
  fullName: 'Rakesh Sharma',
  gmail: 'owner@gmail.com',
  hasPassword: true,
  id: 'shop-1',
  isGmailVerify: true,
  legacyAddress: null,
  provider: 'gamil',
  shopName: 'Sharma General Store',
};
const savedAddress = {
  city: 'New Delhi',
  line1: '12 Main Bazaar Road',
  pincode: '110001',
  source: 'manual' as const,
  state: 'Delhi',
};

/** Granted permissions on the fake phone, and how the system answers requests. */
let granted: Set<string>;
let answer: (permissions: string[]) => {
  result: 'granted' | 'denied' | 'never_ask_again';
  slow: boolean;
};
let requestMultiple: jest.SpyInstance;

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.mocked(authApi.restoreSession).mockResolvedValue(false);
  setOS('android');
  granted = new Set();
  answer = () => ({ result: 'granted', slow: true });
  jest
    .spyOn(PermissionsAndroid, 'check')
    .mockImplementation(async p => granted.has(p));
  requestMultiple = jest
    .spyOn(PermissionsAndroid, 'requestMultiple')
    .mockImplementation(async list => {
      const { result, slow } = answer(list as string[]);
      // A person needs well over half a second to read and tap a system box.
      if (slow) await new Promise<void>(resolve => setTimeout(resolve, 550));
      if (result === 'granted') list.forEach(p => granted.add(p));
      return Object.fromEntries(list.map(p => [p, result])) as any;
    });
  // iOS: nothing allowed yet.
  geolocation.checkPermission.mockResolvedValue('undetermined' as any);
});

afterEach(() => {
  setOS(originalOS, originalVersion);
  jest.restoreAllMocks();
});

async function renderIntro() {
  const onDone = jest.fn();
  const screen = await render(<PermissionsIntroScreen onDone={onDone} />, {
    withShop: false,
  });
  return { onDone, screen };
}

describe('Permissions intro (Android)', () => {
  test('one step, location, with its reasons; never asks for contacts', async () => {
    const { onDone, screen } = await renderIntro();

    const text = screen.text();
    // A single step: no "1 of 1" progress.
    expect(text).not.toContain('1 of 1');
    expect(text).toContain(t('permissions.location.why'));
    expect(text).toContain(t('permissions.location.never'));
    expect(text).toContain('Why we need this');
    expect(text).toContain('What we never do');
    expect(text).not.toContain('contacts');

    await screen.press('Allow: Find your shop address');
    await waitForDialog();
    expect(requestMultiple).toHaveBeenLastCalledWith([
      P.ACCESS_FINE_LOCATION,
      P.ACCESS_COARSE_LOCATION,
    ]);
    expect(requestMultiple).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(PERMISSIONS_INTRO_KEY)).toBe('yes');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('never asks for SMS, phone or contacts permissions', async () => {
    const { onDone, screen } = await renderIntro();
    const seen = screen.text();
    await screen.press('Allow: Find your shop address');
    await waitForDialog();
    expect(onDone).toHaveBeenCalled();
    const asked = requestMultiple.mock.calls.flatMap(([list]) => list as string[]);
    expect(asked).not.toContain(P.SEND_SMS);
    expect(asked).not.toContain(P.READ_PHONE_STATE);
    expect(asked).not.toContain(P.READ_CONTACTS);
    expect(seen).not.toContain('SMS');
    expect(seen).not.toContain('Choose your SIM');
  });

  test('Not now asks nothing and finishes', async () => {
    const { onDone, screen } = await renderIntro();
    await screen.press('Not now');
    expect(requestMultiple).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(PERMISSIONS_INTRO_KEY)).toBe('yes');
  });

  test('a refusal moves on with no error', async () => {
    answer = () => ({ result: 'denied', slow: true });
    const { onDone, screen } = await renderIntro();
    await screen.press('Allow: Find your shop address');
    await waitForDialog();
    expect(screen.text()).not.toContain('did not show');
    expect(onDone).toHaveBeenCalled();
  });

  test('blocked (no box shown): helper text and Open settings; coming back allowed finishes', async () => {
    answer = () => ({ result: 'never_ask_again', slow: false });
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockResolvedValue(undefined);
    let onAppState: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((
      _: string,
      listener: any,
    ) => {
      onAppState = listener;
      return { remove: jest.fn() };
    }) as any);
    const { onDone, screen } = await renderIntro();

    await screen.press('Allow: Find your shop address');
    await waitForDialog();
    expect(screen.text()).toContain(
      'Android did not show the permission box. You can turn it on in Settings.',
    );
    await screen.press('Open settings');
    expect(openSettings).toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();

    granted.add(P.ACCESS_FINE_LOCATION);
    await ReactTestRenderer.act(async () => {
      onAppState?.('active');
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('location already allowed: finishes straight away', async () => {
    granted = new Set([P.ACCESS_FINE_LOCATION]);
    const { onDone } = await renderIntro();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(requestMultiple).not.toHaveBeenCalled();
  });
});

test('iOS has only the location step', async () => {
  setOS('ios');
  const { onDone, screen } = await renderIntro();
  expect(screen.text()).toContain(t('permissions.location.why'));
  expect(screen.text()).not.toContain('SMS');
  expect(screen.text()).not.toContain('contacts');
  await screen.press('Not now');
  expect(onDone).toHaveBeenCalled();
});

// --- Sign-up, address step and the navigator ---------------------------------

const navigationRef = createNavigationContainerRef<RootStackParamList>();
let auth: ReturnType<typeof useAuth> | null = null;
function AuthSpy() {
  auth = useAuth();
  return null;
}

async function renderApp({
  loggedIn,
  introDone = true,
  languageChosen = true,
}: {
  loggedIn: boolean;
  introDone?: boolean;
  languageChosen?: boolean;
}) {
  if (introDone) await AsyncStorage.setItem(PERMISSIONS_INTRO_KEY, 'yes');
  if (languageChosen) await AsyncStorage.setItem('@kaapy/languageChosen', 'yes');
  jest.mocked(authApi.restoreSession).mockResolvedValue(loggedIn);
  return render(
    <NavigationContainer ref={navigationRef}>
      <AuthSpy />
      <RootNavigator />
    </NavigationContainer>,
    { withShop: false },
  );
}

describe('Address after sign-up', () => {
  beforeEach(() => {
    setOS('ios');
    jest.mocked(customersApi.fetchCustomers).mockResolvedValue({
      items: [],
      limit: 30,
      page: 1,
      summary: { customersWithDue: 0, totalCustomers: 0, totalDue: 0 },
      total: 0,
    } as any);
    jest.mocked(shopApi.fetchMyShop).mockResolvedValue(shopWithoutAddress);
    jest
      .mocked(shopApi.saveShopAddress)
      .mockResolvedValue({ ...shopWithoutAddress, address: savedAddress });
  });

  test('first launch: language, Welcome, Create account, shop, the permissions intro, then the shop sign-up', async () => {
    const screen = await renderApp({ introDone: false, languageChosen: false, loggedIn: false });
    expect(navigationRef.getCurrentRoute()?.name).toBe('LanguageSelect');
    await screen.pressButton('Continue');
    expect(navigationRef.getCurrentRoute()?.name).toBe('Welcome');
    await screen.pressButton('Create account');
    expect(navigationRef.getCurrentRoute()?.name).toBe('RoleSelect');
    await screen.press('I own a shop');
    expect(navigationRef.getCurrentRoute()?.name).toBe('PermissionsIntro');
    await screen.press('Not now');
    expect(navigationRef.getCurrentRoute()?.name).toBe('Register');
    expect(await AsyncStorage.getItem(PERMISSIONS_INTRO_KEY)).toBeTruthy();
  });

  test('Register → verify → required address step (no back, no skip) → Home', async () => {
    jest
      .mocked(authApi.verifyGmail)
      .mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    const screen = await renderApp({ loggedIn: false });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('VerifyGmail', { gmail: 'new@gmail.com' });
    });

    await screen.type('6-digit verification code', '482913');
    await screen.pressButton('Verify');
    expect(authApi.verifyGmail).toHaveBeenCalledWith('new@gmail.com', '482913');

    expect(navigationRef.getCurrentRoute()?.name).toBe('AddressSetup');
    const text = screen.text();
    expect(text).toContain('Where is your shop?');
    expect(text).toContain('Your address helps customers recognise your shop');
    expect(text).toContain('Step 3 of 3');
    expect(text).not.toContain('Skip for now');
    expect(
      screen.root.findAll(n => n.props.accessibilityLabel === 'Back'),
    ).toHaveLength(0);

    await screen.press('Enter address manually');
    await screen.type('Address line', savedAddress.line1);
    await screen.type('City', savedAddress.city);
    await screen.type('State', savedAddress.state);
    await screen.type('PIN code', savedAddress.pincode);
    await screen.pressButton('Save address');

    expect(shopApi.saveShopAddress).toHaveBeenCalledWith(savedAddress);
    expect(navigationRef.getCurrentRoute()?.name).toBe('Home');
  });

  test('a wrong code and too many tries stay on the verify screen', async () => {
    const screen = await renderApp({ loggedIn: false });
    await ReactTestRenderer.act(async () => {
      navigationRef.navigate('VerifyGmail', { gmail: 'new@gmail.com' });
    });
    await screen.type('6-digit verification code', '000000');

    jest.mocked(authApi.verifyGmail).mockRejectedValueOnce(apiError(400, { code: 'invalid_code' }));
    await screen.pressButton('Verify');
    expect(screen.text()).toContain('That code is not right');

    jest.mocked(authApi.verifyGmail).mockRejectedValueOnce(apiError(400, { code: 'too_many_attempts' }));
    await screen.pressButton('Verify');
    expect(screen.text()).toContain('Too many wrong codes');
    expect(navigationRef.getCurrentRoute()?.name).toBe('VerifyGmail');
  });

  test('an existing shop without an address can skip, once per session', async () => {
    const screen = await renderApp({ loggedIn: true });
    expect(screen.text()).toContain('Where is your shop?');
    expect(screen.text()).toContain('One quick step');

    await screen.press('Skip for now');
    expect(navigationRef.getCurrentRoute()?.name).toBe('Home');
    expect(screen.text()).not.toContain('Where is your shop?');
  });

  test('a shop with an address (or an old free-text one) goes straight to Home', async () => {
    jest
      .mocked(shopApi.fetchMyShop)
      .mockResolvedValue({
        ...shopWithoutAddress,
        legacyAddress: 'Main Bazaar',
      });
    await renderApp({ loggedIn: true });
    expect(navigationRef.getCurrentRoute()?.name).toBe('Home');
  });

  test('Google sign-in that creates a shop gets the required address step', async () => {
    jest.mocked(googleApi.loginWithGoogle).mockResolvedValue({
      accessToken: 'a',
      isNewShop: true,
      refreshToken: 'r',
      user: {
        fullName: 'R',
        gmail: 'g@gmail.com',
        id: 'shop-1',
        shopName: 'R',
      },
    });
    const screen = await renderApp({ loggedIn: false });
    await ReactTestRenderer.act(async () => {
      await auth!.loginWithGoogle('id-token');
    });
    expect(screen.text()).toContain('Where is your shop?');
    expect(screen.text()).not.toContain('Skip for now');
  });

  test('Google sign-in of an existing shop without an address can skip', async () => {
    jest.mocked(googleApi.loginWithGoogle).mockResolvedValue({
      accessToken: 'a',
      isNewShop: false,
      refreshToken: 'r',
      user: {
        fullName: 'R',
        gmail: 'g@gmail.com',
        id: 'shop-1',
        shopName: 'R',
      },
    });
    const screen = await renderApp({ loggedIn: false });
    await ReactTestRenderer.act(async () => {
      await auth!.loginWithGoogle('id-token');
    });
    expect(screen.text()).toContain('Skip for now');
  });
});
