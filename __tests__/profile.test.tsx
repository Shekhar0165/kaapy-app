import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import * as nitroGeolocation from 'react-native-nitro-geolocation';

import * as accountApi from '../src/api/account';
import * as shopApi from '../src/api/shop';
import type { Shop } from '../src/api/shop';
import { ChangePasswordScreen } from '../src/screens/ChangePasswordScreen';
import { EditShopScreen } from '../src/screens/EditShopScreen';
import { ProfileScreen } from '../src/screens/ProfileScreen';
import { ShopAddressScreen } from '../src/screens/ShopAddressScreen';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');
jest.mock('../src/api/account');

// Resolves to __mocks__/nitro-geolocation.ts through jest's moduleNameMapper.
const geolocation = jest.mocked(nitroGeolocation);
const mockedShopApi = jest.mocked(shopApi);
const mockedAccountApi = jest.mocked(accountApi);

const baseShop: Shop = {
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

jest.setTimeout(30000);

beforeEach(() => {
  jest.clearAllMocks();
  // clearAllMocks keeps implementations; reset the API mocks so tests don't leak into each other.
  Object.values(mockedShopApi).forEach((fn) => jest.isMockFunction(fn) && fn.mockReset());
  mockedAccountApi.changePassword.mockReset();
  mockedShopApi.fetchMyShop.mockResolvedValue(baseShop);
});

describe('Profile', () => {
  test('shows the real shop with a Verified badge and every row', async () => {
    const screen = await render(<ProfileScreen navigation={makeNavigation()} route={{} as any} />);
    const text = screen.text();
    expect(text).toContain('Sharma General Store');
    expect(text).toContain('owner@gmail.com');
    expect(text).toContain('Verified');
    expect(text).toContain('Add your shop address');
    expect(text).toContain('Edit shop details');
    expect(text).toContain('Change password');
    expect(text).toContain('Log out');
    expect(text.toLowerCase()).not.toContain('soon');
  });

  test('My shop QR code and Withdraw money come first, each opening its screen', async () => {
    const navigation = makeNavigation();
    const screen = await render(<ProfileScreen navigation={navigation} route={{} as any} />);
    const text = screen.text();
    expect(text.indexOf('My shop QR code')).toBeLessThan(text.indexOf('Shop address'));
    expect(text.indexOf('Withdraw money')).toBeLessThan(text.indexOf('Shop address'));

    await screen.press('My shop QR code: Customers scan it to join your khata');
    expect(navigation.navigate).toHaveBeenLastCalledWith('ShopQr');
    await screen.press('Withdraw money');
    expect(navigation.navigate).toHaveBeenLastCalledWith('Withdraw');
    await screen.press('Bank account');
    expect(navigation.navigate).toHaveBeenLastCalledWith('BankAccount');
  });

  test('shows the saved address as a summary', async () => {
    mockedShopApi.fetchMyShop.mockResolvedValue({
      ...baseShop,
      address: {
        city: 'New Delhi',
        line1: '12 Main Bazaar Road',
        line2: 'Near Hanuman Mandir',
        pincode: '110001',
        source: 'manual',
        state: 'Delhi',
      },
    });
    const screen = await render(<ProfileScreen navigation={makeNavigation()} route={{} as any} />);
    expect(screen.text()).toContain('12 Main Bazaar Road, Near Hanuman Mandir, New Delhi, Delhi 110001');
  });

  test('shows an error with a retry when loading fails', async () => {
    mockedShopApi.fetchMyShop.mockRejectedValueOnce(apiError(500, {}));
    const screen = await render(<ProfileScreen navigation={makeNavigation()} route={{} as any} />);
    expect(screen.text()).toContain('Something went wrong on our side');

    await screen.pressButton('Try again');
    expect(screen.text()).toContain('Sharma General Store');
  });

  test('asks before logging out, in the popup', async () => {
    const screen = await render(<ProfileScreen navigation={makeNavigation()} route={{} as any} />);
    await screen.press('Log out');
    expect(screen.text()).toContain('Log out of Kaapy?');
    await screen.pressPopupButton('Cancel');
    expect(screen.text()).not.toContain('Log out of Kaapy?');
  });
});

describe('Edit shop details', () => {
  test('save is disabled until the name changes, then saves and goes back', async () => {
    mockedShopApi.updateShopName.mockResolvedValue({ ...baseShop, shopName: 'Gupta Kirana' });
    const navigation = makeNavigation();
    const screen = await render(<EditShopScreen navigation={navigation} route={{} as any} />);

    const save = await screen.pressButton('Save changes');
    expect(save.props.accessibilityState).toMatchObject({ disabled: true });
    expect(mockedShopApi.updateShopName).not.toHaveBeenCalled();

    await screen.type('Shop name', '  Gupta Kirana ');
    await screen.pressButton('Save changes');
    expect(mockedShopApi.updateShopName).toHaveBeenCalledWith('Gupta Kirana');
    expect(navigation.goBack).toHaveBeenCalled();
  });

  test('shows a validation error under the field', async () => {
    const screen = await render(<EditShopScreen navigation={makeNavigation()} route={{} as any} />);
    await screen.type('Shop name', 'A');
    await screen.pressButton('Save changes');
    expect(screen.text()).toContain('Shop name must be at least 2 characters.');
    expect(mockedShopApi.updateShopName).not.toHaveBeenCalled();
  });

  test('email is read-only', async () => {
    const screen = await render(<EditShopScreen navigation={makeNavigation()} route={{} as any} />);
    expect(screen.input('Email').props.editable).toBe(false);
    expect(screen.text()).toContain('Verified email');
  });
});

describe('Change password', () => {
  async function fill(screen: Awaited<ReturnType<typeof render>>, next: string, confirm: string) {
    await screen.type('Current password', 'OldPassword1');
    await screen.type('New password', next);
    await screen.type('Confirm new password', confirm);
  }

  test('passwords are hidden with a show toggle', async () => {
    const screen = await render(<ChangePasswordScreen navigation={makeNavigation()} route={{} as any} />);
    expect(screen.input('New password').props.secureTextEntry).toBe(true);
    // Each password field has its own toggle; the second one belongs to "New password".
    const toggles = screen.root.findAll(
      (node) => node.props.accessibilityLabel === 'Show password' && typeof node.props.onPress === 'function',
    );
    await ReactTestRenderer.act(async () => toggles[1].props.onPress());
    expect(screen.input('New password').props.secureTextEntry).toBe(false);
  });

  test('rejects mismatched passwords locally', async () => {
    const screen = await render(<ChangePasswordScreen navigation={makeNavigation()} route={{} as any} />);
    await fill(screen, 'NewPassword1', 'Different1');
    await screen.pressButton('Change password');
    expect(screen.text()).toContain('Passwords do not match.');
    expect(mockedAccountApi.changePassword).not.toHaveBeenCalled();
  });

  test('shows the wrong-current-password error under the field', async () => {
    mockedAccountApi.changePassword.mockRejectedValue(
      apiError(403, { code: 'WRONG_PASSWORD', message: 'Current password is incorrect' }),
    );
    const screen = await render(<ChangePasswordScreen navigation={makeNavigation()} route={{} as any} />);
    await fill(screen, 'NewPassword1', 'NewPassword1');
    await screen.pressButton('Change password');
    expect(screen.text()).toContain('Your current password is not right.');
  });

  test('shows the lockout message', async () => {
    mockedAccountApi.changePassword.mockRejectedValue(
      apiError(429, { code: 'TOO_MANY_ATTEMPTS', message: 'Too many' }),
    );
    const screen = await render(<ChangePasswordScreen navigation={makeNavigation()} route={{} as any} />);
    await fill(screen, 'NewPassword1', 'NewPassword1');
    await screen.pressButton('Change password');
    expect(screen.text()).toContain('Too many wrong tries. Please wait 30 minutes and try again.');
  });

  test('succeeds and goes back', async () => {
    mockedAccountApi.changePassword.mockResolvedValue(undefined);
    const navigation = makeNavigation();
    const screen = await render(<ChangePasswordScreen navigation={navigation} route={{} as any} />);
    await fill(screen, 'NewPassword1', 'NewPassword1');
    await screen.pressButton('Change password');
    expect(mockedAccountApi.changePassword).toHaveBeenCalledWith('OldPassword1', 'NewPassword1');
    expect(navigation.goBack).toHaveBeenCalled();
  });

  test('explains there is no password for Google accounts', async () => {
    mockedShopApi.fetchMyShop.mockResolvedValue({ ...baseShop, hasPassword: false, provider: 'google' });
    const screen = await render(<ChangePasswordScreen navigation={makeNavigation()} route={{} as any} />);
    expect(screen.text()).toContain('You signed in with Google, so there is no password to change.');
    expect(screen.text()).not.toContain('Current password');
  });
});

describe('Shop address', () => {
  test('manual entry validates the PIN code and saves', async () => {
    mockedShopApi.saveShopAddress.mockResolvedValue(baseShop);
    const navigation = makeNavigation();
    const screen = await render(<ShopAddressScreen navigation={navigation} route={{} as any} />);

    await screen.press('Enter address manually');
    await screen.type('Address line', '12 Main Bazaar Road');
    await screen.type('City', 'New Delhi');
    await screen.type('State', 'Delhi');
    await screen.type('PIN code', '01100');
    await screen.pressButton('Save address');
    expect(screen.text()).toContain('Enter a valid 6-digit PIN code.');
    expect(mockedShopApi.saveShopAddress).not.toHaveBeenCalled();

    await screen.type('PIN code', '110001');
    await screen.pressButton('Save address');
    expect(mockedShopApi.saveShopAddress).toHaveBeenCalledWith({
      city: 'New Delhi',
      line1: '12 Main Bazaar Road',
      pincode: '110001',
      source: 'manual',
      state: 'Delhi',
    });
    expect(navigation.goBack).toHaveBeenCalled();
  });

  test('current location fills the form, shows the accuracy and saves the coordinates after confirmation', async () => {
    mockedShopApi.reverseGeocode.mockResolvedValue({
      area: 'Connaught Place',
      city: 'New Delhi',
      line1: '4 Janpath',
      pincode: '110001',
      state: 'Delhi',
    });
    mockedShopApi.saveShopAddress.mockResolvedValue(baseShop);
    const screen = await render(<ShopAddressScreen navigation={makeNavigation()} route={{} as any} />);

    await screen.press('Use my current location');
    expect(mockedShopApi.reverseGeocode).toHaveBeenCalledWith({ lat: 28.6139, lng: 77.209 });
    expect(screen.text()).toContain('Location found, about 25 m accuracy');
    expect(screen.input('Address line').props.value).toBe('4 Janpath');
    expect(mockedShopApi.saveShopAddress).not.toHaveBeenCalled();

    // Editable before saving.
    await screen.type('Address line', 'Shop 7, 4 Janpath');
    await screen.pressButton('Save address');
    expect(mockedShopApi.saveShopAddress).toHaveBeenCalledWith(
      expect.objectContaining({
        line1: 'Shop 7, 4 Janpath',
        location: { lat: 28.6139, lng: 77.209 },
        source: 'gps',
      }),
    );
  });

  test('a failed lookup still allows typing, and Try again fills the empty form', async () => {
    mockedShopApi.reverseGeocode.mockRejectedValueOnce(apiError(503, {}));
    const screen = await render(<ShopAddressScreen navigation={makeNavigation()} route={{} as any} />);
    await screen.press('Use my current location');
    expect(screen.text()).toContain('could not find the address for it');
    expect(screen.input('Address line').props.value).toBe('');

    mockedShopApi.reverseGeocode.mockResolvedValueOnce({
      area: '',
      city: 'Pune',
      line1: 'FC Road',
      pincode: '411004',
      state: 'Maharashtra',
    });
    await screen.press('Try again');
    expect(screen.input('Address line').props.value).toBe('FC Road');
    expect(screen.text()).not.toContain('could not find the address');
  });

  test('no connection to Kaapy is a network error, not a lookup failure', async () => {
    const { AxiosError } = jest.requireActual('axios');
    mockedShopApi.reverseGeocode.mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK'));
    const screen = await render(<ShopAddressScreen navigation={makeNavigation()} route={{} as any} />);
    await screen.press('Use my current location');
    expect(screen.text()).toContain('could not reach Kaapy');
  });

  test('blocked permission offers Open settings and manual entry', async () => {
    geolocation.requestPermission.mockResolvedValueOnce('denied');
    geolocation.getPermissionDetails.mockResolvedValueOnce({
      accuracy: 'unknown',
      canAskAgain: false,
      scope: 'none',
      settingsGuidance: 'reviewSettings',
      status: 'denied',
    } as any);
    const screen = await render(<ShopAddressScreen navigation={makeNavigation()} route={{} as any} />);
    await screen.press('Use my current location');
    expect(screen.text()).toContain('Location is turned off for Kaapy');
    expect(screen.findButton('Open settings')).toBeTruthy();
    expect(mockedShopApi.reverseGeocode).not.toHaveBeenCalled();

    await screen.press('Enter manually');
    expect(screen.input('Address line').props.value).toBe('');
  });

  test('a denial offers Try again, and GPS off gets its own message', async () => {
    geolocation.requestPermission.mockResolvedValueOnce('denied');
    const screen = await render(<ShopAddressScreen navigation={makeNavigation()} route={{} as any} />);
    await screen.press('Use my current location');
    expect(screen.text()).toContain('Kaapy needs location permission');
    expect(screen.findButton('Try again')).toBeTruthy();

    geolocation.hasServicesEnabled.mockResolvedValueOnce(false);
    await screen.press('Try again');
    expect(screen.text()).toContain("Your phone's location is off");
    expect(screen.findButton('Enter manually')).toBeTruthy();
  });
});
