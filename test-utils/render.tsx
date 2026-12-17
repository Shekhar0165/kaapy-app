import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AxiosError, AxiosHeaders } from 'axios';

import { AuthProvider } from '../src/auth';
import { PopupProvider } from '../src/components/Popup';
import { ToastProvider } from '../src/components/Toast';
import { CustomerSessionProvider } from '../src/customer/CustomerSession';
import { ShopProvider } from '../src/shop/ShopProvider';
import { mountedTrees } from './mounted';

const metrics = {
  frame: { height: 844, width: 390, x: 0, y: 0 },
  insets: { bottom: 0, left: 0, right: 0, top: 0 },
};

/** An axios error carrying an HTTP response, as the API client would throw. */
export function apiError(status: number, data: object): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('Request failed', String(status), config, null, {
    config,
    data,
    headers: {},
    status,
    statusText: '',
  });
}

export function makeNavigation() {
  return {
    addListener: jest.fn(() => () => undefined),
    canGoBack: () => true,
    goBack: jest.fn(),
    navigate: jest.fn(),
    popTo: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
    setParams: jest.fn(),
  } as any;
}

/** Renders inside the app's providers and returns helpers to read and drive the screen. */
export async function render(element: React.ReactElement, { withShop = true } = {}) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <AuthProvider>
        <CustomerSessionProvider>
          <SafeAreaProvider initialMetrics={metrics}>
            <ToastProvider>
              <PopupProvider>{withShop ? <ShopProvider>{element}</ShopProvider> : element}</PopupProvider>
            </ToastProvider>
          </SafeAreaProvider>
        </CustomerSessionProvider>
      </AuthProvider>,
    );
  });
  mountedTrees.add(renderer);

  const root = renderer.root;
  // Match by props: Pressable/TextInput component types aren't stable under the test renderer.
  const byLabel = (label: string, handler: 'onPress' | 'onChangeText') => {
    const [match] = root.findAll(
      (node) => node.props.accessibilityLabel === label && typeof node.props[handler] === 'function',
    );
    if (!match) throw new Error(`No element labelled "${label}" with ${handler}`);
    return match;
  };
  const textInside = (node: ReactTestRenderer.ReactTestInstance) =>
    node.findAllByType(Text).map((t) => [t.props.children].flat(Infinity).join(''));

  return {
    root,
    /** Unmounts the tree so timers (toasts, countdowns) can't fire after the test. */
    unmount: async () => {
      if (!mountedTrees.delete(renderer)) return;
      await ReactTestRenderer.act(async () => {
        renderer.unmount();
      });
    },
    /** Presses an inline text link (e.g. a FooterLink) by its text. */
    pressLink: async (text: string) => {
      const [link] = root.findAll(
        (node) =>
          node.props.accessibilityRole === 'link' &&
          typeof node.props.onPress === 'function' &&
          [node.props.children].flat(Infinity).join('') === text,
      );
      if (!link) throw new Error(`No link with text "${text}"`);
      await ReactTestRenderer.act(async () => {
        link.props.onPress();
      });
    },
    rerender: async (next: React.ReactElement) => {
      await ReactTestRenderer.act(async () => {
        renderer.update(
          <AuthProvider>
            <CustomerSessionProvider>
              <SafeAreaProvider initialMetrics={metrics}>
                <ToastProvider>
                  <PopupProvider>{withShop ? <ShopProvider>{next}</ShopProvider> : next}</PopupProvider>
                </ToastProvider>
              </SafeAreaProvider>
            </CustomerSessionProvider>
          </AuthProvider>,
        );
      });
    },
    text: () =>
      root
        .findAllByType(Text)
        .map((node) => [node.props.children].flat(Infinity).join(''))
        .join('\n'),
    input: (label: string) => {
      // Read-only inputs have no onChangeText, so match on a `value` being passed.
      const [match] = root.findAll(
        (node) => node.props.accessibilityLabel === label && 'value' in node.props,
      );
      if (!match) throw new Error(`No input labelled "${label}"`);
      return match;
    },
    type: async (label: string, value: string) => {
      await ReactTestRenderer.act(async () => {
        byLabel(label, 'onChangeText').props.onChangeText(value);
      });
    },
    press: async (label: string) => {
      await ReactTestRenderer.act(async () => {
        byLabel(label, 'onPress').props.onPress();
      });
    },
    findButton: (text: string) =>
      root.findAll(
        (node) =>
          node.props.accessibilityRole === 'button' &&
          typeof node.props.onPress === 'function' &&
          textInside(node).includes(text),
      )[0],
    pressButton: async (text: string) => {
      const [button] = root.findAll(
        (node) =>
          node.props.accessibilityRole === 'button' &&
          typeof node.props.onPress === 'function' &&
          textInside(node).includes(text),
      );
      if (!button) throw new Error(`No button with text "${text}"`);
      await ReactTestRenderer.act(async () => {
        button.props.onPress();
      });
      return button;
    },
    /**
     * Presses a button in the open popup. The popup renders last, so this is the
     * last button with that text (its button often repeats the one that opened it).
     */
    pressPopupButton: async (text: string) => {
      const buttons = root.findAll(
        (node) =>
          node.props.accessibilityRole === 'button' &&
          typeof node.props.onPress === 'function' &&
          textInside(node).includes(text),
      );
      const button = buttons.at(-1);
      if (!button) throw new Error(`No popup button with text "${text}"`);
      await ReactTestRenderer.act(async () => {
        await button.props.onPress();
      });
    },
    /** Lets timers (debounce) and pending promises settle. */
    advance: async (ms: number) => {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(ms);
      });
    },
  };
}
