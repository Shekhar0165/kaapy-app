import { Clipboard } from 'react-native';

/**
 * Puts text on the phone's clipboard. Uses React Native's own Clipboard
 * module (deprecated in JS but still built into Android and iOS in RN 0.87,
 * so no extra native library is needed). If it is ever removed, swap this one
 * function for @react-native-clipboard/clipboard.
 */
export function copyText(text: string): void {
  Clipboard.setString(text);
}
