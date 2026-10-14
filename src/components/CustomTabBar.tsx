import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import type { ComponentType } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { fonts, palette, sizes } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { BarChartIcon, UserIcon, UsersIcon } from './icons';

type TabIcon = ComponentType<{ color: string; size?: number }>;

const ICONS: Record<string, TabIcon> = {
  Customers: UsersIcon,
  Balance: BarChartIcon,
  Profile: UserIcon,
};

// Nested screens that keep the tab bar visible; others (ledger, forms) use the full screen.
const TAB_BAR_ROUTES = new Set(['Home', 'ProfileHome']);

export function CustomTabBar({ state, navigation }: BottomTabBarProps) {
  const { s } = useScale();
  const insets = useSafeAreaInsets();
  const styles = createStyles(s);
  const { t } = useTranslation();

  const nestedRoute = getFocusedRouteNameFromRoute(state.routes[state.index]);
  if (nestedRoute && !TAB_BAR_ROUTES.has(nestedRoute)) {
    return null;
  }

  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: insets.bottom }]}>
      {state.routes.map((route, index) => {
        const label = t(`tabs.${route.name}`, { defaultValue: route.name });
        const isFocused = state.index === index;
        const Icon = ICONS[route.name] ?? UsersIcon;
        const color = isFocused ? palette.accent : palette.muted;

        function handlePress() {
          const event = navigation.emit({
            canPreventDefault: true,
            target: route.key,
            type: 'tabPress',
          });

          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name, route.params);
          }
        }

        return (
          <Pressable
            key={route.key}
            accessibilityLabel={label}
            accessibilityRole="tab"
            accessibilityState={{ selected: isFocused }}
            onPress={handlePress}
            style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
          >
            <Icon color={color} size={s(24)} />
            <Text
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              numberOfLines={1}
              style={[styles.label, isFocused ? styles.labelActive : null]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function createStyles(s: Scale) {
  return StyleSheet.create({
    bar: {
      backgroundColor: palette.surface,
      borderTopColor: palette.border,
      borderTopWidth: 1,
      flexDirection: 'row',
    },
    tab: {
      alignItems: 'center',
      flex: 1,
      gap: s(4),
      minHeight: s(sizes.tabBarHeight),
      paddingHorizontal: s(4),
      paddingVertical: s(6),
      justifyContent: 'center',
    },
    tabPressed: {
      opacity: 0.7,
    },
    label: {
      color: palette.muted,
      ...fonts.semiBold,
      fontSize: s.font(12),
    },
    labelActive: {
      color: palette.accent,
      ...fonts.bold,
    },
  });
}
