import { forwardRef, useState } from 'react';
import type { TextInputInstance, TextInputProps } from 'react-native';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { fonts, palette, radius, sizes } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { EyeIcon, EyeOffIcon } from './icons';
import { t } from '../i18n';

type Props = TextInputProps & {
  label: string;
  /** Fixed text shown before the input, e.g. a "+91" country code. */
  prefix?: string;
  /** Validation message shown under the field. */
  error?: string;
  /** Muted note shown under the field when there is no error. */
  hint?: string;
  /** Hide the text by default and show an eye button to reveal it. */
  secureToggle?: boolean;
};

export const FormInput = forwardRef<TextInputInstance, Props>(function FormInputField(
  { label, prefix, error, hint, secureToggle, style, onFocus, onBlur, editable = true, ...rest },
  ref,
) {
  const { s } = useScale();
  const [isFocused, setIsFocused] = useState(false);
  const [isHidden, setIsHidden] = useState(true);
  const styles = createStyles(s, isFocused, Boolean(error), editable);

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.field}>
        {prefix ? (
          <View style={styles.prefixBox}>
            <Text style={styles.prefix}>{prefix}</Text>
          </View>
        ) : null}
        <TextInput
          ref={ref}
          accessibilityHint={error}
          accessibilityLabel={label}
          editable={editable}
          placeholderTextColor={palette.placeholder}
          style={[styles.input, style]}
          onFocus={(event) => {
            setIsFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setIsFocused(false);
            onBlur?.(event);
          }}
          {...rest}
          {...(secureToggle ? { secureTextEntry: isHidden } : null)}
        />
        {secureToggle ? (
          <Pressable
            accessibilityLabel={isHidden ? t('common.showPassword') : t('common.hidePassword')}
            accessibilityRole="button"
            hitSlop={4}
            onPress={() => setIsHidden((hidden) => !hidden)}
            style={styles.toggle}
          >
            {isHidden ? (
              <EyeIcon color={palette.muted} size={s(20)} />
            ) : (
              <EyeOffIcon color={palette.muted} size={s(20)} />
            )}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
});

function createStyles(
  s: Scale,
  isFocused: boolean,
  hasError: boolean,
  editable: boolean,
) {
  return StyleSheet.create({
    wrapper: {
      gap: s(8),
    },
    label: {
      color: palette.text,
      ...fonts.semiBold,
      fontSize: s.font(14),
    },
    field: {
      alignItems: 'center',
      backgroundColor: editable ? palette.surface : palette.background,
      borderColor: hasError || isFocused ? palette.accent : palette.border,
      borderRadius: radius.input,
      borderWidth: 1.5,
      flexDirection: 'row',
      minHeight: s.line(sizes.inputHeight),
      overflow: 'hidden',
    },
    prefixBox: {
      alignSelf: 'stretch',
      borderColor: palette.border,
      borderRightWidth: 1.5,
      justifyContent: 'center',
      paddingHorizontal: s(14),
    },
    prefix: {
      color: palette.muted,
      ...fonts.semiBold,
      fontSize: s.font(16),
    },
    input: {
      color: editable ? palette.text : palette.muted,
      flex: 1,
      ...fonts.regular,
      fontSize: s.font(16),
      alignSelf: 'stretch',
      paddingHorizontal: s(16),
      paddingVertical: s(8),
    },
    toggle: {
      alignItems: 'center',
      alignSelf: 'stretch',
      justifyContent: 'center',
      width: s(48),
    },
    error: {
      color: palette.accent,
      ...fonts.semiBold,
      fontSize: s.font(13),
      marginTop: s(-2),
    },
    hint: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(13),
      marginTop: s(-2),
    },
  });
}
