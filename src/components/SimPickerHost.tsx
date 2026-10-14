import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { registerSimPicker, simLabel, type ActiveSim } from '../services/simChoice';
import { fonts, palette, radius, sizes } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { t } from '../i18n';

type Request = { sims: ActiveSim[]; resolve: (sim: ActiveSim | null) => void };

/**
 * The one "Send messages from which SIM?" bottom sheet. Mounted while logged
 * in; shown by requestSimChoice() after an entry is saved (never before).
 * Dismissing it counts as no choice.
 */
export function SimPickerHost() {
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const styles = createStyles(s);
  const [request, setRequest] = useState<Request | null>(null);

  useEffect(() => registerSimPicker(setRequest), []);

  const close = (sim: ActiveSim | null) => request?.resolve(sim);

  return (
    <Modal
      animationType="slide"
      onRequestClose={() => close(null)}
      statusBarTranslucent
      transparent
      visible={Boolean(request)}
    >
      <Pressable accessibilityLabel={t('common.close')} onPress={() => close(null)} style={styles.backdrop} />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, s(20)) }]}>
        <View style={styles.handle} />
        <Text accessibilityRole="header" style={styles.title}>
          {t('sim.pickerTitle')}
        </Text>
        <View style={styles.options}>
          {request?.sims.map((sim) => (
            <Pressable
              key={sim.subscriptionId}
              accessibilityLabel={t('permissions.sim.useSim', { sim: simLabel(sim) })}
              accessibilityRole="button"
              onPress={() => close(sim)}
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
            >
              <Text style={styles.optionText}>{simLabel(sim)}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.note}>{t('permissions.sim.changeLater')}</Text>
      </View>
    </Modal>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    backdrop: {
      backgroundColor: 'rgba(35,26,21,0.35)',
      flex: 1,
    },
    sheet: {
      backgroundColor: palette.background,
      borderTopLeftRadius: radius.hero,
      borderTopRightRadius: radius.hero,
      gap: s(16),
      paddingHorizontal: s(24),
      paddingTop: s(12),
    },
    handle: {
      alignSelf: 'center',
      backgroundColor: palette.border,
      borderRadius: 3,
      height: 5,
      width: s(40),
    },
    title: {
      color: palette.text,
      ...fonts.extraBold,
      fontSize: s.font(20),
    },
    options: {
      gap: s(12),
    },
    option: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: radius.button,
      borderWidth: 1.5,
      minHeight: s(sizes.buttonHeight),
      paddingHorizontal: s(12),
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.7,
    },
    optionText: {
      color: palette.text,
      ...fonts.bold,
      fontSize: s.font(17),
    },
    note: {
      color: palette.muted,
      ...fonts.regular,
      fontSize: s.font(14),
      textAlign: 'center',
    },
  });
}
