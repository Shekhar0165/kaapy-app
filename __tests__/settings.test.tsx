import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { AppState, Linking, PermissionsAndroid, Platform, Switch, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import * as shopApi from '../src/api/shop';
import type { Shop } from '../src/api/shop';
import { i18n } from '../src/i18n';
import { LanguagePickerScreen, LanguageSelectScreen } from '../src/screens/LanguageScreens';
import { resetTestSmsCooldownForTests, SettingsScreen } from '../src/screens/SettingsScreen';
import { WelcomeScreen } from '../src/screens/WelcomeScreen';
import { resetSimChoiceForTests } from '../src/services/simChoice';
import { resetTextSizeForTests } from '../src/theme/textSize';
import { apiError, makeNavigation, render } from '../test-utils/render';

const mockGetActiveSims = jest.fn();
const mockSendSms = jest.fn();
jest.mock('../specs/NativeKaapySms', () => ({
  __esModule: true,
  default: {
    addListener: jest.fn(),
    getActiveSims: (...args: unknown[]) => mockGetActiveSims(...args),
    removeListeners: jest.fn(),
    sendSms: (...args: unknown[]) => mockSendSms(...args),
  },
}));
jest.mock('../src/api/shop');

jest.setTimeout(30000);

const P = PermissionsAndroid.PERMISSIONS;
const JIO = { carrierName: 'Jio', slotIndex: 0, subscriptionId: 3 };
const AIRTEL = { carrierName: 'Airtel', slotIndex: 1, subscriptionId: 7 };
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
  resetSimChoiceForTests();
  resetTextSizeForTests();
  resetTestSmsCooldownForTests();
  setOS('android');
  granted = new Set([P.READ_PHONE_STATE, P.SEND_SMS]);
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
  mockGetActiveSims.mockResolvedValue({ canList: true, defaultSmsSubscriptionId: -1, sims: [JIO, AIRTEL] });
  mockSendSms.mockResolvedValue({ errorCode: 0, result: 'sent' });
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
    const notify = switchByLabel(screen, 'Send a message to the customer on every entry');
    expect(notify.props.value).toBe(true);

    await ReactTestRenderer.act(async () => notify.props.onValueChange(false));
    expect(shopApi.updateShopSettings).toHaveBeenLastCalledWith({ notifyCustomers: false });
    expect(switchByLabel(screen, 'Send a message to the customer on every entry').props.value).toBe(false);

    await ReactTestRenderer.act(async () =>
      switchByLabel(screen, 'If the SMS fails, email the customer (when their email is saved)').props.onValueChange(false),
    );
    expect(shopApi.updateShopSettings).toHaveBeenLastCalledWith({ emailFallback: false });

    await ReactTestRenderer.act(async () =>
      switchByLabel(screen, 'Show the item or note in the message').props.onValueChange(false),
    );
    expect(shopApi.updateShopSettings).toHaveBeenLastCalledWith({ includeNote: false });
  });

  test('a failed save puts the switch back and says so', async () => {
    jest.mocked(shopApi.updateShopSettings).mockRejectedValueOnce(apiError(500, {}));
    const { screen } = await renderSettings();
    await ReactTestRenderer.act(async () =>
      switchByLabel(screen, 'Send a message to the customer on every entry').props.onValueChange(false),
    );
    expect(switchByLabel(screen, 'Send a message to the customer on every entry').props.value).toBe(true);
    expect(screen.text()).toContain('Could not save the setting. Please try again.');
  });

  test('message language: English (cheapest) or the app language, with the cost note', async () => {
    const { screen } = await renderSettings();
    expect(screen.text()).toContain('Messages in your language are longer and may use 2 to 3 SMS from your plan.');
    await screen.press('Same as app language (English)');
    expect(shopApi.updateShopSettings).toHaveBeenLastCalledWith({ messageLanguage: 'app' });
    await screen.press('English, Cheapest');
    expect(shopApi.updateShopSettings).toHaveBeenLastCalledWith({ messageLanguage: 'en' });
  });
});

describe('Settings: SMS SIM', () => {
  test('two SIMs: selectable rows saved where the sender reads them', async () => {
    const { screen } = await renderSettings();
    expect(screen.text()).toContain('SIM 1 · Jio');
    expect(screen.text()).toContain('Pick the SIM that sends messages to your customers.');
    await screen.press('Use SIM 2 · Airtel'.replace('Use ', ''));
    expect(JSON.parse((await AsyncStorage.getItem('@kaapy/sms-sim'))!)).toEqual(AIRTEL);
  });

  test('one SIM: shown without a choice', async () => {
    mockGetActiveSims.mockResolvedValue({ canList: true, defaultSmsSubscriptionId: 3, sims: [JIO] });
    const { screen } = await renderSettings();
    expect(screen.text()).toContain('Messages are sent from SIM 1 · Jio');
  });

  test('no SIM', async () => {
    mockGetActiveSims.mockResolvedValue({ canList: true, defaultSmsSubscriptionId: -1, sims: [] });
    const { screen } = await renderSettings();
    expect(screen.text()).toContain('No SIM card found in this phone');
  });

  test('phone permission missing: Allow, and Open settings once Android stops asking', async () => {
    granted.delete(P.READ_PHONE_STATE);
    jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({ [P.READ_PHONE_STATE]: 'never_ask_again' } as any);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const { screen } = await renderSettings();
    expect(screen.text()).toContain('To see which SIM cards are in your phone');

    const allow = screen.findButton('Allow');
    await ReactTestRenderer.act(async () => allow.props.onPress());
    await screen.pressButton('Open settings');
    expect(openSettings).toHaveBeenCalled();
  });

  test('iOS has no SIM section, no test SMS, and no SMS or phone permission rows', async () => {
    setOS('ios');
    const { screen } = await renderSettings();
    const text = screen.text();
    expect(text).not.toContain('SMS SIM');
    expect(text).not.toContain('Send a test SMS');
    expect(text).not.toContain('Phone and SIM info');
    expect(text).toContain('Location');
    expect(text).toContain('Contacts');
  });
});

describe('Settings: test SMS', () => {
  test('sends a sample from the chosen SIM, shows the result in plain words, and waits 30 seconds', async () => {
    const nowSpy = jest.spyOn(Date, 'now');
    let now = 1_800_000_000_000;
    nowSpy.mockImplementation(() => now);
    await AsyncStorage.setItem('@kaapy/sms-sim', JSON.stringify(AIRTEL));
    const { screen } = await renderSettings();

    await screen.type('Mobile number for the test SMS', '98765 43210');
    await screen.pressButton('Send test SMS');
    expect(mockSendSms).toHaveBeenCalledWith(
      '+919876543210',
      'Test message from Kaapy. Your customers will get their entry messages from this SIM.',
      expect.stringMatching(/^test-/),
      7,
    );
    expect(screen.text()).toContain('Sent. The test message left your phone.');

    now += 10_000;
    await screen.pressButton('Send test SMS');
    expect(mockSendSms).toHaveBeenCalledTimes(1);
    expect(screen.text()).toContain('Please wait 20 seconds before the next test.');

    now += 21_000;
    mockSendSms.mockResolvedValueOnce({ errorCode: 4, result: 'no_service' });
    await screen.pressButton('Send test SMS');
    expect(screen.text()).toContain('No mobile signal.');
    expect(screen.text()).toContain('Error code 4');
  });

  test('a wrong number is caught before anything is sent', async () => {
    const { screen } = await renderSettings();
    await screen.type('Mobile number for the test SMS', '12345');
    await screen.pressButton('Send test SMS');
    expect(mockSendSms).not.toHaveBeenCalled();
    expect(screen.text()).toContain('Enter a 10-digit mobile number.');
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

  test('language row shows the native name and opens the list', async () => {
    const { navigation, screen } = await renderSettings();
    await screen.press('Language: English');
    expect(navigation.navigate).toHaveBeenCalledWith('SettingsLanguage');
  });

  test('permissions show Allowed / Not allowed with the reason, and recheck on focus and app return', async () => {
    granted = new Set([P.READ_PHONE_STATE]);
    let onAppState: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, listener: any) => {
      onAppState = listener;
      return { remove: jest.fn() };
    }) as any);
    const navigation = settingsNavigation();
    const { screen } = await renderSettings(navigation);
    expect(screen.text()).toContain('Phone and SIM info');
    expect(screen.text()).toContain('To fill in your shop address automatically with one tap.');
    expect(screen.text().match(/Not allowed/g)?.length).toBe(3);

    granted.add(P.ACCESS_FINE_LOCATION);
    await ReactTestRenderer.act(async () => onAppState?.('active'));
    expect(screen.text().match(/Not allowed/g)?.length).toBe(2);

    granted.add(P.READ_CONTACTS);
    await ReactTestRenderer.act(async () => navigation.emit('focus'));
    expect(screen.text().match(/Not allowed/g)?.length).toBe(1);

    await screen.press('Allow: SMS');
    expect(PermissionsAndroid.requestMultiple).toHaveBeenLastCalledWith([P.SEND_SMS]);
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
    expect(screen.root.findAll((node) => node.props.accessibilityRole === 'radio' && typeof node.props.onPress === 'function')).toHaveLength(12);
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
