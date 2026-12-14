import { useEffect } from 'react';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { CustomTabBar } from '../components/CustomTabBar';
import { useToast } from '../components/Toast';
import { useCustomerSession } from '../customer/CustomerSession';
import { CustomerAccountScreen, CustomerLanguageScreen } from '../screens/customer/CustomerAccountScreen';
import { CustomerHomeScreen } from '../screens/customer/CustomerHomeScreen';
import { CustomerKhataScreen } from '../screens/customer/CustomerKhataScreen';
import { CustomerKhatasScreen } from '../screens/customer/CustomerKhatasScreen';
import { CustomerLocationScreen, shouldOfferLocation } from '../screens/customer/CustomerLocationScreen';
import { CustomerPayScreen } from '../screens/customer/CustomerPayScreen';
import { CustomerPaymentsScreen } from '../screens/customer/CustomerPaymentsScreen';
import { CustomerPhoneScreen } from '../screens/customer/CustomerPhoneScreen';
import { CustomerScoreScreen } from '../screens/customer/CustomerScoreScreen';
import { CustomerScanScreen } from '../screens/customer/CustomerScanScreen';
import { CustomerShopScreen } from '../screens/customer/CustomerShopScreen';
import { CustomerUpdatesScreen } from '../screens/customer/CustomerUpdatesScreen';
import { getLaunchPush, subscribeForegroundPush, subscribePushOpened, type KhataPush } from '../services/firebase';
import { palette } from '../theme/theme';
import { CustomerHistoryScreen } from '../screens/HistoryScreen';
import type { CustomerTabParamList, RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<CustomerTabParamList>();

// Screens slide in from the right (native, so it costs no JS frames); back swipes follow the finger.
const stackOptions = {
  animation: 'slide_from_right',
  animationDuration: 280,
  contentStyle: { backgroundColor: palette.background },
  fullScreenGestureEnabled: true,
  headerShown: false,
} as const;

function renderTabBar(props: BottomTabBarProps) {
  return <CustomTabBar {...props} />;
}

function CustomerTabs() {
  const { unreadCount } = useCustomerSession();
  return (
    <Tab.Navigator
      screenOptions={{ animation: 'shift', headerShown: false, sceneStyle: { backgroundColor: palette.background } }}
      tabBar={renderTabBar}
    >
      <Tab.Screen component={CustomerHomeScreen} name="Shops" />
      <Tab.Screen component={CustomerKhatasScreen} name="Khatas" />
      <Tab.Screen
        component={CustomerUpdatesScreen}
        name="Updates"
        options={{ tabBarBadge: unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : undefined }}
      />
      <Tab.Screen component={CustomerHistoryScreen} name="History" />
      <Tab.Screen component={CustomerAccountScreen} name="Account" />
    </Tab.Navigator>
  );
}

/**
 * Push notifications while signed in as a customer: one that arrives with the
 * app open shows a toast and refreshes the screens; tapping one (app in the
 * background or closed) opens that khata.
 */
function usePushHandling() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { markDataChanged, refreshUnread } = useCustomerSession();
  const { showToast } = useToast();

  useEffect(() => {
    const openKhata = (push: KhataPush) => {
      markDataChanged();
      refreshUnread();
      if (push.khataId) navigation.navigate('CustomerKhata', { khataId: push.khataId });
    };
    getLaunchPush().then(async (push) => {
      if (push) {
        openKhata(push);
        return;
      }
      // Once per account, right after sign-in: offer to share the location (Not now skips it).
      if (await shouldOfferLocation()) navigation.navigate('CustomerLocation', { firstTime: true });
    });
    const unsubscribeOpened = subscribePushOpened(openKhata);
    const unsubscribeForeground = subscribeForegroundPush((push) => {
      if (push.title) showToast(push.title);
      markDataChanged();
      refreshUnread();
    });
    return () => {
      unsubscribeOpened();
      unsubscribeForeground();
    };
  }, [markDataChanged, navigation, refreshUnread, showToast]);
}

function CustomerTabsWithPush() {
  usePushHandling();
  return <CustomerTabs />;
}

/** Signed in as a customer: shops, their khatas, updates and account. Never any shop screen. */
export function CustomerNavigator() {
  return (
    <Stack.Navigator screenOptions={stackOptions}>
      <Stack.Screen component={CustomerTabsWithPush} name="CustomerTabs" />
      <Stack.Screen component={CustomerKhataScreen} name="CustomerKhata" />
      <Stack.Screen component={CustomerShopScreen} name="CustomerShop" />
      <Stack.Screen component={CustomerScanScreen} name="CustomerScan" />
      <Stack.Screen component={CustomerLanguageScreen} name="CustomerLanguage" />
      <Stack.Screen component={CustomerPhoneScreen} name="CustomerPhone" />
      <Stack.Screen component={CustomerLocationScreen} name="CustomerLocation" />
      <Stack.Screen component={CustomerPayScreen} name="CustomerPay" />
      <Stack.Screen component={CustomerPaymentsScreen} name="CustomerPayments" />
      <Stack.Screen component={CustomerScoreScreen} name="CustomerScore" />
    </Stack.Navigator>
  );
}
