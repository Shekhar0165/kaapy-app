import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { fonts, palette } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { BellIcon } from './icons';

/** The bell at the top of a screen: opens Updates; a gold count shows unread ones. */
export function NotificationBell({ unread, onPress }: { unread: number; onPress: () => void }) {
  const { s } = useScale();
  const styles = createStyles(s);
  const { t } = useTranslation();
  const label = t('tabs.Updates');
  const count = unread > 99 ? '99+' : String(unread);
  return (
    <Pressable
      accessibilityLabel={unread > 0 ? `${label}, ${t('tabs.unread', { number: count })}` : label}
      accessibilityRole="button"
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.bell, pressed && styles.pressed]}
    >
      <BellIcon color={palette.text} size={s(22)} />
      {unread > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    bell: {
      alignItems: 'center',
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: s(22),
      borderWidth: 1,
      height: s(44),
      justifyContent: 'center',
      width: s(44),
    },
    pressed: { opacity: 0.7 },
    badge: {
      alignItems: 'center',
      backgroundColor: palette.gold,
      borderColor: palette.surface,
      borderRadius: s(10),
      borderWidth: 2,
      justifyContent: 'center',
      minWidth: s(20),
      paddingHorizontal: s(4),
      position: 'absolute',
      right: -s(4),
      top: -s(4),
    },
    badgeText: {
      color: palette.onGold,
      ...fonts.bold,
      fontSize: s.font(11),
    },
  });
}
