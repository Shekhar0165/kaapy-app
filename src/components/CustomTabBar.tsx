import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { useEffect, useRef, type ComponentType } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { motion, useReduceMotion } from '../animations/motion';
import { fonts, palette, radius, sizes } from '../theme/theme';
import { useScale, type Scale } from '../theme/useScale';
import { BarChartIcon, BellIcon, BookIcon, HistoryIcon, StoreIcon, UserIcon, UsersIcon } from './icons';

/** A raised round button in the middle of the bar (the customer app's Scan), like PhonePe's. */
export type CenterAction = { label: string; Icon: TabIcon; onPress: () => void };

type TabIcon = ComponentType<{ color: string; size?: number }>;

const ICONS: Record<string, TabIcon> = {
  Customers: UsersIcon,
  Balance: BarChartIcon,
  History: HistoryIcon,
  Profile: StoreIcon,
  // Customer app
  Shops: StoreIcon,
  Khatas: BookIcon,
  Updates: BellIcon,
  Account: UserIcon,
};

// Nested screens that keep the tab bar visible; others (ledger, forms) use the full screen.
const TAB_BAR_ROUTES = new Set(['Home', 'ProfileHome']);

export function CustomTabBar({ state, navigation, descriptors, center }: BottomTabBarProps & { center?: CenterAction }) {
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
      {state.routes.flatMap((route, index) => {
        const label = t(`tabs.${route.name}`, { defaultValue: route.name });
        const isFocused = state.index === index;
        const Icon = ICONS[route.name] ?? UsersIcon;
        const color = isFocused ? palette.accent : palette.muted;
        const badge = descriptors[route.key]?.options.tabBarBadge;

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

        const tab = (
          <Pressable
            key={route.key}
            accessibilityLabel={badge !== undefined ? `${label}, ${t('tabs.unread', { number: String(badge) })}` : label}
            accessibilityRole="tab"
            accessibilityState={{ selected: isFocused }}
            onPress={handlePress}
            style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
          >
            <TabIcon badge={badge} color={color} Icon={Icon} isFocused={isFocused} s={s} styles={styles} />
            <Text
              numberOfLines={2}
              style={[styles.label, isFocused ? styles.labelActive : null]}
            >
              {label}
            </Text>
          </Pressable>
        );
        // The centre button goes after the first half of the tabs.
        const isMiddle = center && index === Math.floor(state.routes.length / 2) - 1;
        return isMiddle ? [tab, <CenterButton key="center" action={center} styles={styles} s={s} />] : [tab];
      })}
    </View>
  );
}

function CenterButton({ action, s, styles }: { action: CenterAction; s: Scale; styles: ReturnType<typeof createStyles> }) {
  const { Icon } = action;
  return (
    <Pressable
      accessibilityLabel={action.label}
      accessibilityRole="button"
      onPress={action.onPress}
      style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
      testID="tab-center"
    >
      <View style={styles.centerCircle}>
        <Icon color={palette.onAccent} size={s(28)} />
      </View>
      <Text numberOfLines={2} style={[styles.label, styles.centerLabel]}>
        {action.label}
      </Text>
    </Pressable>
  );
}

/**
 * The tab's icon: when it becomes the current tab a soft green pill grows in
 * behind it and the icon springs up a little; a new badge count pops.
 */
function TabIcon({
  badge,
  color,
  Icon,
  isFocused,
  s,
  styles,
}: {
  badge: string | number | undefined;
  color: string;
  Icon: TabIcon;
  isFocused: boolean;
  s: Scale;
  styles: ReturnType<typeof createStyles>;
}) {
  const reduce = useReduceMotion();
  const focus = useRef(new Animated.Value(isFocused ? 1 : 0)).current;
  const pop = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduce) {
      focus.setValue(isFocused ? 1 : 0);
      return;
    }
    Animated.spring(focus, { ...motion.spring, toValue: isFocused ? 1 : 0 }).start();
  }, [focus, isFocused, reduce]);

  useEffect(() => {
    if (reduce || badge === undefined) return;
    pop.setValue(0.6);
    Animated.spring(pop, { ...motion.spring, damping: 8, toValue: 1 }).start();
  }, [badge, pop, reduce]);

  return (
    <View style={[styles.iconWrap, { height: s(30), width: s(56) }]}>
      <Animated.View
        style={[
          styles.pill,
          {
            opacity: focus,
            transform: [{ scaleX: focus.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
          },
        ]}
      />
      <Animated.View style={{ transform: [{ translateY: focus.interpolate({ inputRange: [0, 1], outputRange: [0, -1] }) }, { scale: focus.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] }}>
        <Icon color={color} size={s(22)} />
        {badge !== undefined ? (
          <Animated.View style={[styles.badge, { transform: [{ scale: pop }] }]}>
            <Text style={styles.badgeText}>{String(badge)}</Text>
          </Animated.View>
        ) : null}
      </Animated.View>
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
      gap: s(3),
      minHeight: s(sizes.tabBarHeight),
      paddingHorizontal: s(2),
      paddingBottom: s(10),
      paddingTop: s(8),
      justifyContent: 'center',
    },
    tabPressed: {
      opacity: 0.7,
    },
    iconWrap: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    pill: {
      backgroundColor: palette.accentSoft,
      borderRadius: radius.pill,
      bottom: 0,
      left: 0,
      position: 'absolute',
      right: 0,
      top: 0,
    },
    label: {
      color: palette.muted,
      ...fonts.medium,
      fontSize: s.font(13),
      lineHeight: s.line(16),
      textAlign: 'center',
    },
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
      right: -s(12),
      top: -s(6),
    },
    badgeText: {
      color: palette.onGold,
      ...fonts.bold,
      fontSize: s.font(11),
    },
    // Raised above the bar: a green circle with a white ring, lifted half out of the bar.
    centerCircle: {
      alignItems: 'center',
      backgroundColor: palette.accent,
      borderColor: palette.surface,
      borderRadius: s(32),
      borderWidth: s(4),
      elevation: 6,
      height: s(64),
      justifyContent: 'center',
      marginTop: -s(30),
      shadowColor: '#000',
      shadowOffset: { height: 3, width: 0 },
      shadowOpacity: 0.18,
      shadowRadius: 6,
      width: s(64),
    },
    centerLabel: {
      color: palette.accent,
      ...fonts.bold,
    },
    labelActive: {
      color: palette.accent,
      ...fonts.bold,
    },
  });
}
