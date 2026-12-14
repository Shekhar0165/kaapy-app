import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { AppState, PermissionsAndroid, Platform, Switch, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import * as shopApi from '../src/api/shop';
import type { Shop } from '../src/api/shop';
import { i18n } from '../src/i18n';
import { LanguagePickerScreen, LanguageSelectScreen } from '../src/screens/LanguageScreens';
import { SettingsScreen } from '../src/screens/SettingsScreen';
import { WelcomeScreen } from '../src/screens/WelcomeScreen';
import { resetTextSizeForTests } from '../src/theme/textSize';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/shop');

jest.setTimeout(30000);

const P = PermissionsAndroid.PERMISSIONS;
const originalOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value: os });

const shop: Shop = {
  address: null,
  fullName: 'Rakesh',
  gmail: 'o@gmail.com',
  hasPassword: true,
  id: 's1',
  isGmailVerify: true,
  language: 'en',
  legacyAddress: null,
  provider: 'gamil',
  settings: { emailFallback: true, includeNote: true, messageLanguage: 'en', notifyCustomers: true },
  shopName: 'Sharma',
};

let granted: Set<string>;

function settingsNavigation() {
  const listeners: Record<string, (() => void)[]> = {};
  return {
    ...makeNavigation(),
    addListener: jest.fn((event: string, callback: () => void) => {
      (listeners[event] ??= []).push(callback);
      return () => undefined;
    }),
    emit: (event: string) => listeners[event]?.forEach((callback) => callback()),
  } as any;
}

async function renderSettings(navigation = settingsNavigation()) {
  const screen = await render(<SettingsScreen navigation={navigation} route={{} as any} />);
  return { navigation, screen };
}

const switchByLabel = (screen: Awaited<ReturnType<typeof render>>, label: string) =>
  screen.root.findAll((node) => node.type === Switch && node.props.accessibilityLabel === label)[0];

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetTextSizeForTests();
  setOS('android');
  granted = new Set();
  jest.spyOn(PermissionsAndroid, 'check').mockImplementation(async (p) => granted.has(p));
  jest.spyOn(PermissionsAndroid, 'requestMultiple').mockImplementation(async (list) => {
    list.forEach((p) => granted.add(p));
    return Object.fromEntries(list.map((p) => [p, 'granted'])) as any;
  });
  jest.mocked(shopApi.fetchMyShop).mockResolvedValue(shop);
  jest.mocked(shopApi.updateShopSettings).mockImplementation(async (update) => ({
    ...shop,
    language: update.language ?? shop.language,
    settings: { ...shop.settings!, ...update },
  }));
});

afterEach(async () => {
  setOS(originalOS);
  jest.restoreAllMocks();
  await ReactTestRenderer.act(async () => {
    await i18n.changeLanguage('en');
  });
});

describe('Settings: messages to customers', () => {
  test('switches save only the changed setting on the server', async () => {
    const { screen } = await renderSettings();
    const notify = switchByLabel(screen, 'Tell the customer about every entry (in the Kaapy app, or by email if saved)');
    expect(notify.props.value).toBe(true);

    await ReactTestRenderer.act(async () => notify.props.onValueChange(false));
    expect(shopApi.updateShopSettings).toHaveBeenLastCalledWith({ notifyCustomers: false });
    expect(switchByLabel(screen, 'Tell the customer about every entry (in the Kaapy app, or by email if saved)').props.value).toBe(false);

    await ReactTestRenderer.act(async () =>
      switchByLabel(screen, 'Show the item or note in the message').props.onValueChange(false),
    );
    expect(shopApi.updateShopSettings).toHaveBeenLastCalledWith({ includeNote: false });
  });

  test('a failed save puts the switch back and says so', async () => {
    jest.mocked(shopApi.updateShopSettings).mockRejectedValueOnce(apiError(500, {}));
    const { screen } = await renderSettings();
    await ReactTestRenderer.act(async () =>
      switchByLabel(screen, 'Tell the customer about every entry (in the Kaapy app, or by email if saved)').props.onValueChange(false),
    );
    expect(switchByLabel(screen, 'Tell the customer about every entry (in the Kaapy app, or by email if saved)').props.value).toBe(true);
    expect(screen.text()).toContain('Could not save the setting. Please try again.');
  });

  test('message language: English or the app language', async () => {
    const { screen } = await renderSettings();
    await screen.press('Same as app language (English)');
    expect(shopApi.updateShopSettings).toHaveBeenLastCalledWith({ messageLanguage: 'app' });
    await screen.press('English');
    expect(shopApi.updateShopSettings).toHaveBeenLastCalledWith({ messageLanguage: 'en' });
  });

  test.each(['android', 'ios'])('%s: nothing about SMS or SIM cards anywhere', async (os) => {
    setOS(os);
    const { screen } = await renderSettings();
    const text = screen.text();
    expect(text).not.toContain('SMS');
    for (const gone of ['SMS SIM', 'Phone and SIM info', 'Choose your SIM', 'SIM 1']) expect(text).not.toContain(gone);
    expect(text).toContain('Location');
    // Customers are added by hand only: no contacts permission.
    expect(text).not.toContain('Contacts');
  });
});

describe('Settings: app, permissions, about', () => {
  test('text size: three choices with a live sample', async () => {
    const { screen } = await renderSettings();
    const sampleSize = () =>
      [screen.root.findAll((node) => node.type === Text && node.props.children === 'Ramesh Kumar owes you ₹1,200.')[0]
        .props.style].flat(Infinity).reduce((size: number, style: { fontSize?: number }) => style?.fontSize ?? size, 0);
    const normal = sampleSize();
    await screen.press('Extra large');
    expect(sampleSize()).toBeCloseTo(normal * 1.3, 0);
    expect(await AsyncStorage.getItem('@kaapy/text-size')).toBe('xlarge');
    await screen.press('Large');
    expect(sampleSize()).toBeCloseTo(normal * 1.15, 0);
  });

  test('Show QR sits at the top and opens the shop QR code', async () => {
    const { navigation, screen } = await renderSettings();
    const button = screen.findButton('Show QR');
    expect(button).toBeDefined();
    // Above every section.
    expect(screen.text().indexOf('Show QR')).toBeLessThan(screen.text().indexOf('Settings'));
    await screen.pressButton('Show QR');
    expect(navigation.navigate).toHaveBeenCalledWith('ShopQr');
  });

  test('language row shows the native name and opens the list', async () => {
    const { navigation, screen } = await renderSettings();
    await screen.press('Language: English');
    expect(navigation.navigate).toHaveBeenCalledWith('SettingsLanguage');
  });

  test('permissions show Allowed / Not allowed with the reason, and recheck on focus and app return', async () => {
    let onAppState: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, listener: any) => {
      onAppState = listener;
      return { remove: jest.fn() };
    }) as any);
    const navigation = settingsNavigation();
    const { screen } = await renderSettings(navigation);
    expect(screen.text()).toContain('To fill in your shop address automatically with one tap.');
    expect(screen.text().match(/Not allowed/g)?.length).toBe(1);

    granted.add(P.ACCESS_FINE_LOCATION);
    await ReactTestRenderer.act(async () => onAppState?.('active'));
    expect(screen.text()).not.toContain('Not allowed');

    // Rechecked on focus too.
    granted.delete(P.ACCESS_FINE_LOCATION);
    granted.delete(P.ACCESS_COARSE_LOCATION);
    await ReactTestRenderer.act(async () => navigation.emit('focus'));
    expect(screen.text().match(/Not allowed/g)?.length).toBe(1);

    await screen.press('Allow: Location');
    expect(PermissionsAndroid.requestMultiple).toHaveBeenLastCalledWith([P.ACCESS_FINE_LOCATION, P.ACCESS_COARSE_LOCATION]);
    expect(screen.text()).not.toContain('Not allowed');
  });

  test('about: version, licenses; empty links are hidden', async () => {
    const { navigation, screen } = await renderSettings();
    expect(screen.text()).toMatch(/\d+(\.\d+)* \(build \d+\)/);
    await screen.press('Open source licenses');
    expect(navigation.navigate).toHaveBeenCalledWith('Licenses');
    expect(screen.text()).not.toContain('Privacy policy');
    expect(screen.text()).not.toContain('Source code');
  });
});

describe('Language screens', () => {
  test('first launch: phone language preselected, cards switch the text live, Continue saves the choice', async () => {
    await i18n.changeLanguage('ta');
    const onDone = jest.fn();
    const screen = await render(<LanguageSelectScreen onDone={onDone} />, { withShop: false });
    const taChoose = i18n.getResource('ta', 'translation', 'language.choose');
    expect(screen.text()).toContain(taChoose);
    expect(screen.text()).toContain('अपनी भाषा चुनें');

    const card = (label: string) =>
      screen.root.findAll((node) => node.props.accessibilityRole === 'radio' && node.props.accessibilityLabel === label)[0];
    expect(card('தமிழ், Tamil').props.accessibilityState.checked).toBe(true);
    // 12 cards only: no Tier 2 language.
    // Count distinct cards: an animated (press-scale) card appears at several levels of the tree.
    const cards = screen.root.findAll((node) => node.props.accessibilityRole === 'radio' && typeof node.props.onPress === 'function');
    expect(new Set(cards.map((node) => node.props.accessibilityLabel)).size).toBe(12);
    expect(screen.text()).not.toContain('اردو');

    await ReactTestRenderer.act(async () => card('हिन्दी, Hindi').props.onPress());
    expect(screen.text()).toContain(i18n.getResource('hi', 'translation', 'language.choose'));
    expect(screen.text()).toContain('Choose your language');
    expect(await AsyncStorage.getItem('@kaapy/languageChosen')).toBeNull();

    await screen.pressButton(i18n.getResource('hi', 'translation', 'common.continue'));
    expect(onDone).toHaveBeenCalled();
    expect(await AsyncStorage.getItem('@kaapy/language')).toBe('hi');
    expect(await AsyncStorage.getItem('@kaapy/languageChosen')).toBe('yes');
  });

  test('Welcome has a language chip that opens the list', async () => {
    const navigation = makeNavigation();
    const screen = await render(<WelcomeScreen navigation={navigation} route={{} as any} />, { withShop: false });
    await screen.press('Language: English. Change language');
    expect(navigation.navigate).toHaveBeenCalledWith('LanguagePicker');
  });

  test('logged in, picking a language also saves it on the shop', async () => {
    const screen = await render(<LanguagePickerScreen navigation={{ goBack: jest.fn() }} />);
    const bengali = screen.root.findAll(
      (node) => node.props.accessibilityRole === 'radio' && node.props.accessibilityLabel === 'বাংলা, Bengali',
    )[0];
    await ReactTestRenderer.act(async () => bengali.props.onPress());
    expect(i18n.language).toBe('bn');
    expect(shopApi.updateShopSettings).toHaveBeenCalledWith({ language: 'bn' });
  });
});
