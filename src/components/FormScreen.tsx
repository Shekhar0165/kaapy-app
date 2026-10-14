import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { BackButton } from './BackButton';

type Props = {
  title: string;
  /** Small progress hint above the title, e.g. "Step 3 of 3". */
  eyebrow?: string;
  subtitle?: ReactNode;
  /** Use 1.5 line height for subtitles that wrap with inline emphasis. */
  relaxedSubtitle?: boolean;
  onBack?: () => void;
  children: ReactNode;
  /** Pinned to the bottom of the screen (e.g. a footer link or the main action). */
  footer?: ReactNode;
};

/**
 * Shared layout for the single-column form screens: back arrow, large title,
 * muted subtitle, fields, and an optional footer pushed to the bottom.
 */
export function FormScreen({
  title,
  eyebrow,
  subtitle,
  relaxedSubtitle,
  onBack,
  children,
  footer,
}: Props) {
  const { s } = useScale();
  const styles = createStyles(s);

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {onBack ? <BackButton onPress={onBack} /> : null}
          {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
          <Text accessibilityRole="header" style={[styles.title, eyebrow ? styles.titleAfterEyebrow : null]}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, relaxedSubtitle ? styles.subtitleRelaxed : null]}>
              {subtitle}
            </Text>
          ) : null}

          {children}

          {footer ? (
            <>
              <View style={styles.spacer} />
              {footer}
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    safeArea: {
      backgroundColor: palette.background,
      flex: 1,
    },
    flex: {
      flex: 1,
    },
    content: {
      flexGrow: 1,
      paddingBottom: s(32),
      paddingHorizontal: s(24),
      paddingTop: s(24),
    },
    eyebrow: {
      color: palette.accent,
      ...fonts.bold,
      fontSize: s.font(14),
      letterSpacing: 0.3,
      marginTop: s(16),
    },
    title: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(30),
      letterSpacing: -0.5,
      marginTop: s(16),
    },
    titleAfterEyebrow: {
      marginTop: s(6),
    },
    subtitle: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(16),
      marginTop: s(8),
    },
    subtitleRelaxed: {
      lineHeight: s.line(24),
    },
    spacer: {
      flex: 1,
      minHeight: s(24),
    },
  });
}

/** "New to Kaapy? Create account" style footer row. */
export function FooterLink({
  prompt,
  action,
  onPress,
}: {
  prompt: string;
  action: string;
  onPress: () => void;
}) {
  const { s } = useScale();

  return (
    <View style={[footerStyles.row, { gap: s(6) }]}>
      <Text style={[footerStyles.prompt, { fontSize: s.font(15) }]}>{prompt}</Text>
      <Text
        accessibilityRole="link"
        onPress={onPress}
        style={[footerStyles.action, { fontSize: s.font(15) }]}
        suppressHighlighting
      >
        {action}
      </Text>
    </View>
  );
}

const footerStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  prompt: {
    color: palette.muted,
    ...fonts.regular,
  },
  action: {
    color: palette.accent,
    ...fonts.bold,
  },
});
