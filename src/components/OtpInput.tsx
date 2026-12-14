import { useRef } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import type { TextInputInstance } from 'react-native';

import { fonts, palette, radius } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { t } from '../i18n';

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  length?: number;
  autoFocus?: boolean;
  accessibilityLabel?: string;
};

/**
 * One real text box per digit. Typing moves to the next box, Backspace on an
 * empty box goes back, and pasting or autofilling the whole code (email or SMS
 * one-time code) into any box fills all of them.
 */
export function OtpInput({
  value,
  onChangeText,
  length = 6,
  autoFocus,
  accessibilityLabel = 'Verification code',
}: Props) {
  const { s } = useScale();
  const styles = createStyles(s);
  const refs = useRef<(TextInputInstance | null)[]>([]);
  const digits = Array.from({ length }, (_, index) => value[index] ?? '');

  const focus = (index: number) => refs.current[Math.max(0, Math.min(length - 1, index))]?.focus();

  function handleChange(index: number, text: string) {
    const typed = text.replace(/\D/g, '');

    // A whole code pasted or autofilled into one box.
    if (typed.length > 1) {
      const pasted = typed.length >= length ? typed.slice(-length) : typed;
      const next = (typed.length >= length ? pasted : (value.slice(0, index) + pasted)).slice(0, length);
      onChangeText(next);
      focus(next.length >= length ? length - 1 : next.length);
      return;
    }

    const chars = digits.slice();
    chars[index] = typed;
    // Keep the code contiguous: an emptied box drops everything after it.
    const next = (typed ? chars.join('') : chars.slice(0, index).join('')).slice(0, length);
    onChangeText(next);
    if (typed && index < length - 1) focus(index + 1);
  }

  function handleKeyPress(index: number, key: string) {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      onChangeText(value.slice(0, index - 1));
      focus(index - 1);
    }
  }

  return (
    <View accessibilityLabel={accessibilityLabel} style={styles.row}>
      {digits.map((digit, index) => (
        <TextInput
          key={index}
          ref={(node) => {
            refs.current[index] = node;
          }}
          accessibilityLabel={
            index === 0 ? accessibilityLabel : t('verify.digitLabel', { index: index + 1, total: length })
          }
          autoComplete={
            index === 0 ? (Platform.OS === 'android' ? 'sms-otp' : 'one-time-code') : 'off'
          }
          autoFocus={autoFocus && index === 0}
          caretHidden
          importantForAutofill={index === 0 ? 'yes' : 'no'}
          keyboardType="number-pad"
          onChangeText={(text) => handleChange(index, text)}
          onFocus={() => {
            // Always continue from the first empty box.
            if (index > value.length) focus(value.length);
          }}
          onKeyPress={({ nativeEvent }) => handleKeyPress(index, nativeEvent.key)}
          selectTextOnFocus
          style={[styles.box, index === Math.min(value.length, length - 1) ? styles.boxActive : null]}
          textAlign="center"
          textContentType={index === 0 ? 'oneTimeCode' : 'none'}
          value={digit}
        />
      ))}
    </View>
  );
}

function createStyles(s: Scale) {
  // Design board .ot: 46x56 white boxes, radius 12, 1px border, 22px bold, gap 8, centred.
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: s(8),
      justifyContent: 'center',
    },
    box: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.input,
      borderWidth: 1,
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(22),
      height: s(56),
      padding: 0,
      width: s(46),
    },
    boxActive: {
      borderColor: palette.accent,
      borderWidth: 1.5,
    },
  });
}
