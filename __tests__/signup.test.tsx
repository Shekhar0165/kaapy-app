import axios from 'axios';
import React from 'react';
import { TextInput } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import * as api from '../src/api/auth';
import { LoginScreen } from '../src/screens/LoginScreen';
import { RegisterScreen } from '../src/screens/RegisterScreen';
import { VerifyGmailScreen } from '../src/screens/VerifyGmailScreen';
import { apiError, makeNavigation, render } from '../test-utils/render';

jest.mock('../src/api/auth', () => ({
  ...jest.requireActual('../src/api/auth'),
  login: jest.fn(),
  register: jest.fn(),
  resendVerification: jest.fn(),
  restoreSession: jest.fn(async () => false),
  verifyGmail: jest.fn(),
}));

jest.setTimeout(30000);

const mocked = jest.mocked(api);

beforeEach(() => {
  jest.clearAllMocks();
  mocked.restoreSession.mockResolvedValue(false);
});

afterEach(() => {
  jest.useRealTimers();
});

async function fillRegister(screen: Awaited<ReturnType<typeof render>>, gmail = ' New@Gmail.com ') {
  await screen.type('Shop name', 'Sharma Store');
  await screen.type('Email', gmail);
  await screen.type('Password', 'Password123');
}

describe('Register', () => {
  test('sends once even when tapped twice, then opens the code screen', async () => {
    let finish!: () => void;
    mocked.register.mockImplementation(
      () => new Promise((resolve) => (finish = () => resolve({ status: 'verification_sent' }))),
    );
    const navigation = makeNavigation();
    const screen = await render(<RegisterScreen navigation={navigation} route={{} as any} />, { withShop: false });
    await fillRegister(screen);

    await screen.press('Send verification code');
    await screen.press('Send verification code');
    expect(mocked.register).toHaveBeenCalledTimes(1);
    expect(mocked.register).toHaveBeenCalledWith({
      fullName: 'Sharma Store',
      gmail: 'new@gmail.com',
      language: 'en',
      password: 'Password123',
      shopName: 'Sharma Store',
    });

    await ReactTestRenderer.act(async () => finish());
    expect(navigation.navigate).toHaveBeenCalledWith('VerifyGmail', { gmail: 'new@gmail.com' });
  });

  test('a registered password email shows the message and a Log in button', async () => {
    mocked.register.mockRejectedValue(
      apiError(409, { code: 'account_exists_password', message: 'x' }),
    );
    const navigation = makeNavigation();
    const screen = await render(<RegisterScreen navigation={navigation} route={{} as any} />, { withShop: false });
    await fillRegister(screen);
    await screen.press('Send verification code');

    expect(screen.text()).toContain('This email is already registered. Please log in.');
    await screen.press('Log in');
    expect(navigation.navigate).toHaveBeenCalledWith('Login');
  });

  test('a Google email shows Continue with Google', async () => {
    mocked.register.mockRejectedValue(apiError(409, { code: 'account_exists_google' }));
    const screen = await render(<RegisterScreen navigation={makeNavigation()} route={{} as any} />, { withShop: false });
    await fillRegister(screen);
    await screen.press('Send verification code');

    expect(screen.text()).toContain('This email is registered with Google. Please use Continue with Google.');
    expect(screen.findButton('Continue with Google')).toBeTruthy();
  });

  test('a failed email says to try again; the retry goes through', async () => {
    mocked.register
      .mockRejectedValueOnce(apiError(503, { code: 'email_send_failed' }))
      .mockResolvedValueOnce({ status: 'verification_sent' });
    const navigation = makeNavigation();
    const screen = await render(<RegisterScreen navigation={navigation} route={{} as any} />, { withShop: false });
    await fillRegister(screen);

    await screen.press('Send verification code');
    expect(screen.text()).toContain('We could not send the code. Please try again.');
    expect(screen.text()).not.toContain('already');

    await screen.press('Send verification code');
    expect(navigation.navigate).toHaveBeenCalledWith('VerifyGmail', { gmail: 'new@gmail.com' });
  });

  test('a code sent under a minute ago is reused with the remaining wait', async () => {
    mocked.register.mockRejectedValue(apiError(429, { code: 'resend_cooldown', retryAfterSeconds: 42 }));
    const navigation = makeNavigation();
    const screen = await render(<RegisterScreen navigation={navigation} route={{} as any} />, { withShop: false });
    await fillRegister(screen);
    await screen.press('Send verification code');
    expect(navigation.navigate).toHaveBeenCalledWith('VerifyGmail', { gmail: 'new@gmail.com', resendInSeconds: 42 });
  });

  test('"Edit email" brings the address back into the form', async () => {
    const screen = await render(
      <RegisterScreen navigation={makeNavigation()} route={{ params: { gmail: 'typo@gmial.com' } } as any} />,
      { withShop: false },
    );
    expect(screen.input('Email').props.value).toBe('typo@gmial.com');
  });
});

describe('Verify code', () => {
  const route = (params: object = {}) => ({ params: { gmail: 'new@gmail.com', ...params } }) as any;
  const boxes = (screen: Awaited<ReturnType<typeof render>>) =>
    screen.root.findAllByType(TextInput).map((box) => box.props.value);

  test('six real boxes; pasting the whole code fills all of them', async () => {
    const screen = await render(<VerifyGmailScreen navigation={makeNavigation()} route={route()} />, { withShop: false });
    expect(screen.root.findAllByType(TextInput)).toHaveLength(6);
    expect(screen.text()).toContain('new@gmail.com');

    // Paste or one-time-code autofill lands in a real box (here the first one).
    const first = screen.root.findAllByType(TextInput)[0];
    expect(first.props.accessibilityLabel).toBe('6-digit verification code');
    expect(first.props.textContentType).toBe('oneTimeCode');
    await ReactTestRenderer.act(async () => first.props.onChangeText('48 29-13'));
    expect(boxes(screen)).toEqual(['4', '8', '2', '9', '1', '3']);

    // Pasting into a later box fills from there too.
    await ReactTestRenderer.act(async () => screen.root.findAllByType(TextInput)[5].props.onChangeText('123456'));
    expect(boxes(screen)).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  test('typing box by box builds the code; backspace on an empty box goes back', async () => {
    const screen = await render(<VerifyGmailScreen navigation={makeNavigation()} route={route()} />, { withShop: false });
    const inputs = () => screen.root.findAllByType(TextInput);
    await ReactTestRenderer.act(async () => inputs()[0].props.onChangeText('4'));
    await ReactTestRenderer.act(async () => inputs()[1].props.onChangeText('8'));
    expect(boxes(screen)).toEqual(['4', '8', '', '', '', '']);
    await ReactTestRenderer.act(async () => inputs()[2].props.onKeyPress({ nativeEvent: { key: 'Backspace' } }));
    expect(boxes(screen)).toEqual(['4', '', '', '', '', '']);
  });

  test('right code logs in', async () => {
    mocked.verifyGmail.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    const screen = await render(<VerifyGmailScreen navigation={makeNavigation()} route={route()} />, { withShop: false });
    await screen.type('6-digit verification code', '482913');
    await screen.pressButton('Verify');
    expect(mocked.verifyGmail).toHaveBeenCalledWith('new@gmail.com', '482913');
  });

  test.each([
    ['invalid_code', 'That code is not right. Please check it and try again.'],
    ['code_expired', 'This code has expired. Tap Resend code to get a new one.'],
    ['too_many_attempts', 'Too many wrong codes. Tap Resend code to get a new one.'],
    ['already_verified', 'This email is already confirmed. Please log in.'],
  ])('%s gets a clear message', async (code, message) => {
    mocked.verifyGmail.mockRejectedValue(apiError(code === 'already_verified' ? 409 : 400, { code }));
    const screen = await render(<VerifyGmailScreen navigation={makeNavigation()} route={route()} />, { withShop: false });
    await screen.type('6-digit verification code', '000000');
    await screen.pressButton('Verify');
    expect(screen.text()).toContain(message);
  });

  test('Resend waits 60 seconds, then sends and restarts the countdown', async () => {
    jest.useFakeTimers();
    mocked.resendVerification.mockResolvedValue({ status: 'verification_sent' });
    const screen = await render(<VerifyGmailScreen navigation={makeNavigation()} route={route()} />, { withShop: false });

    expect(screen.text()).toContain('Resend code in 60s');
    await screen.press('Resend code in 60s');
    expect(mocked.resendVerification).not.toHaveBeenCalled();

    for (let i = 0; i < 60; i++) await screen.advance(1000);
    expect(screen.text()).toContain('Resend code');
    await screen.press('Resend code');
    expect(mocked.resendVerification).toHaveBeenCalledWith('new@gmail.com');
    expect(screen.text()).toContain('We sent a new code. Check your email.');
    expect(screen.text()).toContain('Resend code in 60s');
  });

  test('Edit email goes back to Register with the address', async () => {
    const navigation = makeNavigation();
    const screen = await render(<VerifyGmailScreen navigation={navigation} route={route()} />, { withShop: false });
    await screen.press('Edit email');
    expect(navigation.navigate).toHaveBeenCalledWith('Register', { gmail: 'new@gmail.com' });
  });
});

describe('Login with an unconfirmed email', () => {
  test('sends a new code and opens the code screen', async () => {
    mocked.login.mockRejectedValue(apiError(403, { code: 'email_not_verified' }));
    mocked.resendVerification.mockResolvedValue({ status: 'verification_sent' });
    const navigation = makeNavigation();
    const screen = await render(<LoginScreen navigation={navigation} route={{} as any} />, { withShop: false });
    await screen.type('Email', 'Pending@Gmail.com');
    await screen.type('Password', 'Password123');
    await screen.pressButton('Log in');

    expect(mocked.resendVerification).toHaveBeenCalledWith('pending@gmail.com');
    expect(navigation.navigate).toHaveBeenCalledWith('VerifyGmail', {
      fromLogin: true,
      gmail: 'pending@gmail.com',
      resendInSeconds: undefined,
    });
  });

  test('the code screen explains why it opened', async () => {
    const screen = await render(
      <VerifyGmailScreen
        navigation={makeNavigation()}
        route={{ params: { fromLogin: true, gmail: 'pending@gmail.com' } } as any}
      />,
      { withShop: false },
    );
    expect(screen.text()).toContain('Please confirm your email first. We sent you a new code.');
  });
});

test('the dev code in a register response is never used', async () => {
  const { register } = jest.requireActual<typeof api>('../src/api/auth');
  const post = jest
    .spyOn(axios, 'post')
    .mockResolvedValue({ data: { status: 'verification_sent', verificationCode: '482913' } });

  await expect(register({ fullName: 'A', gmail: 'a@gmail.com', password: 'Password123', shopName: 'A' })).resolves.toEqual({
    status: 'verification_sent',
  });
  post.mockRestore();
});
