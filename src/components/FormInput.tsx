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
      {/* Green and gold: the label sits small inside the white box, above the value. */}
      <View style={styles.field}>
        <View style={styles.column}>
          <Text style={styles.label}>{label}</Text>
          <View style={styles.valueRow}>
            {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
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
          </View>
        </View>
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
      gap: s(6),
    },
    field: {
      alignItems: 'center',
      backgroundColor: editable ? palette.surface : palette.background,
      borderColor: hasError ? palette.danger : isFocused ? palette.accent : palette.border,
      borderRadius: radius.input,
      borderWidth: isFocused || hasError ? 1.5 : 1,
      flexDirection: 'row',
      minHeight: s.line(sizes.inputHeight),
      overflow: 'hidden',
    },
    column: {
      flex: 1,
      paddingHorizontal: s(14),
      paddingVertical: s(8),
    },
    label: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(13),
    },
    valueRow: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: s(6),
    },
    prefix: {
      color: palette.muted,
      ...fonts.semiBold,
      fontSize: s.font(16),
    },
    input: {
      color: editable ? palette.text : palette.muted,
      flex: 1,
      ...fonts.semiBold,
      fontSize: s.font(16),
      minHeight: s.line(24),
      paddingHorizontal: 0,
      paddingVertical: s(2),
    },
    toggle: {
      alignItems: 'center',
      alignSelf: 'stretch',
      justifyContent: 'center',
      width: s(48),
    },
    error: {
      color: palette.danger,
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
