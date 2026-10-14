import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import React from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import Contacts from 'react-native-contacts';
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

const mockGetActiveSims = jest.fn();
jest.mock('../specs/NativeKaapySms', () => ({
  __esModule: true,
  default: {
    addListener: jest.fn(),
    getActiveSims: (...args: unknown[]) => mockGetActiveSims(...args),
    removeListeners: jest.fn(),
    sendSms: jest.fn(),
  },
}));
jest.mock('../src/services/SmsNotifierRunner', () => ({
  SmsNotifierRunner: () => null,
}));
jest.mock('../src/api/shop');
jest.mock('../src/api/auth', () => ({
  ...jest.requireActual('../src/api/auth'),
  restoreSession: jest.fn(),
  verifyGmail: jest.fn(),
}));
jest.mock('../src/services/api', () => ({ loginWithGoogle: jest.fn() }));
jest.mock('../src/api/customers', () => ({
  ...jest.requireActual('../src/api/customers'),
  fetchCustomers: jest.fn(),
  getCachedCustomer: jest.fn(() => undefined),
}));

jest.setTimeout(30000);

const P = PermissionsAndroid.PERMISSIONS;
const geolocation = jest.mocked(nitroGeolocation);
const contacts = jest.mocked(Contacts);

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

const JIO = { carrierName: 'Jio', slotIndex: 0, subscriptionId: 3 };
const AIRTEL = { carrierName: 'Airtel', slotIndex: 1, subscriptionId: 7 };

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
  mockGetActiveSims.mockResolvedValue({
    canList: true,
    defaultSmsSubscriptionId: -1,
    sims: [JIO, AIRTEL],
  });
  // iOS: nothing allowed yet.
  geolocation.checkPermission.mockResolvedValue('undetermined' as any);
  contacts.checkPermission.mockResolvedValue('undefined' as any);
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
  test('one permission per screen with its reasons; Allow on all then two SIMs', async () => {
    const { onDone, screen } = await renderIntro();

    let text = screen.text();
    expect(text).toContain('1 of 4');
    expect(text).toContain(t('permissions.location.why'));
    expect(text).toContain(t('permissions.location.never'));
    expect(text).toContain('Why we need this');
    expect(text).toContain('What we never do');

    await screen.press('Allow: Find your shop address');
    await waitForDialog();
    expect(requestMultiple).toHaveBeenLastCalledWith([
      P.ACCESS_FINE_LOCATION,
      P.ACCESS_COARSE_LOCATION,
    ]);
    expect(screen.text()).toContain('2 of 4');
    expect(screen.text()).toContain(t('permissions.contacts.why'));

    await screen.press('Allow: Pick customers from contacts');
    await waitForDialog();
    expect(requestMultiple).toHaveBeenLastCalledWith([P.READ_CONTACTS]);
    expect(screen.text()).toContain('3 of 4');
    expect(screen.text()).toContain(t('permissions.sms.why'));
    expect(screen.text()).toContain('We never read your messages.');

    await screen.press('Allow: Send SMS to customers');
    await waitForDialog();
    expect(requestMultiple).toHaveBeenLastCalledWith([P.SEND_SMS]);
    text = screen.text();
    expect(text).toContain('4 of 4');
    expect(text).toContain(t('permissions.phone.why'));
    expect(text).toContain('We never see your calls or your phone number.');

    await screen.press('Allow: See your SIM cards');
    await waitForDialog();
    expect(requestMultiple).toHaveBeenLastCalledWith([P.READ_PHONE_STATE]);
    expect(requestMultiple).toHaveBeenCalledTimes(4);

    // Two SIMs: the first is selected by default.
    text = screen.text();
    expect(text).toContain('Choose your SIM');
    expect(text).toContain('You can change this later in Settings');
    const card = (label: string) =>
      screen.root.findAll(
        n =>
          n.props.accessibilityLabel === label &&
          n.props.accessibilityRole === 'radio',
      )[0];
    expect(card('Use SIM 1 · Jio').props.accessibilityState.selected).toBe(
      true,
    );
    expect(card('Use SIM 2 · Airtel').props.accessibilityState.selected).toBe(
      false,
    );

    await screen.press('Use SIM 2 · Airtel');
    expect(card('Use SIM 2 · Airtel').props.accessibilityState.selected).toBe(
      true,
    );
    await screen.press('Continue');

    // Same storage the Profile row and the SMS sender read.
    expect(JSON.parse((await AsyncStorage.getItem('@kaapy/sms-sim'))!)).toEqual(
      AIRTEL,
    );
    expect(await AsyncStorage.getItem(PERMISSIONS_INTRO_KEY)).toBe('yes');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('Not now on every step asks nothing and finishes without the SIM step', async () => {
    const { onDone, screen } = await renderIntro();
    for (let step = 0; step < 4; step++) await screen.press('Not now');
    expect(requestMultiple).not.toHaveBeenCalled();
    expect(mockGetActiveSims).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem(PERMISSIONS_INTRO_KEY)).toBe('yes');
  });

  test('a refusal moves on with no error; phone state refused skips the SIM step', async () => {
    answer = () => ({ result: 'denied', slow: true });
    const { onDone, screen } = await renderIntro();
    for (const title of [
      'Find your shop address',
      'Pick customers from contacts',
      'Send SMS to customers',
    ]) {
      await screen.press(`Allow: ${title}`);
      await waitForDialog();
      expect(screen.text()).not.toContain('did not show');
    }
    await screen.press('Allow: See your SIM cards');
    await waitForDialog();
    expect(screen.text()).not.toContain('Choose your SIM');
    expect(onDone).toHaveBeenCalled();
  });

  test('Back returns to the previous step', async () => {
    const { screen } = await renderIntro();
    await screen.press('Not now');
    expect(screen.text()).toContain('2 of 4');
    await screen.press('Back');
    expect(screen.text()).toContain('1 of 4');
    expect(
      screen.root.findAll(n => n.props.accessibilityLabel === 'Back'),
    ).toHaveLength(0);
  });

  test('blocked (no box shown): helper text and Open settings; coming back allowed moves on', async () => {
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
    const { screen } = await renderIntro();

    await screen.press('Allow: Find your shop address');
    await waitForDialog();
    expect(screen.text()).toContain(
      'Android did not show the permission box. You can turn it on in Settings.',
    );
    expect(screen.text()).toContain('1 of 4');
    await screen.press('Open settings');
    expect(openSettings).toHaveBeenCalled();

    granted.add(P.ACCESS_FINE_LOCATION);
    await ReactTestRenderer.act(async () => {
      onAppState?.('active');
    });
    expect(screen.text()).toContain('2 of 4');
  });

  test('SMS restricted settings on Android 13+ get the extra steps', async () => {
    setOS('android', 33);
    answer = list => ({ result: 'denied', slow: !list.includes(P.SEND_SMS) });
    const { screen } = await renderIntro();
    await screen.press('Not now');
    await screen.press('Not now');
    await screen.press('Allow: Send SMS to customers');
    await waitForDialog();
    expect(screen.text()).toContain(
      'On Android 13 and newer, open Settings, Apps, Kaapy, then the three dots menu, then Allow restricted settings.',
    );
    expect(screen.text()).toContain('3 of 4');
    // Not now still moves on.
    await screen.press('Not now');
    expect(screen.text()).toContain('4 of 4');
  });

  test('one SIM is shown as selected with only Continue', async () => {
    mockGetActiveSims.mockResolvedValue({
      canList: true,
      defaultSmsSubscriptionId: 3,
      sims: [JIO],
    });
    granted = new Set([
      P.ACCESS_FINE_LOCATION,
      P.READ_CONTACTS,
      P.SEND_SMS,
      P.READ_PHONE_STATE,
    ]);
    const { onDone, screen } = await renderIntro();

    expect(screen.text()).toContain('SIM 1 · Jio will be used');
    expect(screen.text()).not.toContain('You can change this later');
    expect(screen.text()).not.toContain('Not now');
    await screen.press('Continue');
    expect(JSON.parse((await AsyncStorage.getItem('@kaapy/sms-sim'))!)).toEqual(
      JIO,
    );
    expect(onDone).toHaveBeenCalled();
  });

  test('steps the phone already allows are left out of the count', async () => {
    granted = new Set([P.ACCESS_COARSE_LOCATION, P.READ_CONTACTS]);
    const { screen } = await renderIntro();
    expect(screen.text()).toContain('1 of 2');
    expect(screen.text()).toContain(t('permissions.sms.why'));
  });
});

test('iOS has only the location and contacts steps', async () => {
  setOS('ios');
  const { onDone, screen } = await renderIntro();
  expect(screen.text()).toContain('1 of 2');
  await screen.press('Not now');
  expect(screen.text()).toContain('2 of 2');
  expect(screen.text()).toContain(t('permissions.contacts.whyIos'));
  expect(screen.text()).not.toContain('SIM');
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

  test('first launch: language, then the permissions intro, then Welcome', async () => {
    const screen = await renderApp({ introDone: false, languageChosen: false, loggedIn: false });
    expect(navigationRef.getCurrentRoute()?.name).toBe('LanguageSelect');
    await screen.pressButton('Continue');
    expect(screen.text()).toContain('1 of 2');
    await screen.press('Not now');
    await screen.press('Not now');
    expect(navigationRef.getCurrentRoute()?.name).toBe('Welcome');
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
