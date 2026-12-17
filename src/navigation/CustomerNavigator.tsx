import { useEffect } from 'react';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useTranslation } from 'react-i18next';

import { CustomTabBar } from '../components/CustomTabBar';
import { ScanIcon } from '../components/icons';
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
import { CustomerKycScreen } from '../screens/KycScreen';
import { CustomerScanScreen } from '../screens/customer/CustomerScanScreen';
import { CustomerShopScreen } from '../screens/customer/CustomerShopScreen';
import { CustomerUpdatesScreen } from '../screens/customer/CustomerUpdatesScreen';
import { getLaunchPush, subscribeForegroundPush, subscribePushOpened, type KhataPush } from '../services/firebase';
import { palette } from '../theme/theme';
import { CustomerHistoryScreen } from '../screens/HistoryScreen';
import { CustomerTransactionDetailsScreen } from '../screens/TransactionDetailsScreen';
import { CustomerReportProblemScreen } from '../screens/ReportProblemScreen';
import { CustomerComplaintDetailsScreen } from '../screens/ComplaintDetailsScreen';
import { CustomerComplaintsScreen } from '../screens/ComplaintsScreen';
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

/** The customer tab bar: Shops, Khatas, a raised Scan in the middle, History, Account. */
function CustomerTabBar(props: BottomTabBarProps) {
  const { t } = useTranslation();
  return (
    <CustomTabBar
      {...props}
      center={{ Icon: ScanIcon, label: t('customerHome.scan'), onPress: () => props.navigation.navigate('CustomerScan') }}
    />
  );
}

function renderTabBar(props: BottomTabBarProps) {
  return <CustomerTabBar {...props} />;
}

function CustomerTabs() {
  return (
    <Tab.Navigator
      screenOptions={{ animation: 'shift', headerShown: false, sceneStyle: { backgroundColor: palette.background } }}
      tabBar={renderTabBar}
    >
      <Tab.Screen component={CustomerHomeScreen} name="Shops" />
      <Tab.Screen component={CustomerKhatasScreen} name="Khatas" />
      <Tab.Screen component={CustomerHistoryScreen} name="History" />
      <Tab.Screen component={CustomerAccountScreen} name="Account" />
    </Tab.Navigator>
  );
}

/**
 * Push notifications while signed in as a customer: one that arrives with the
 * app open shows a toast and refreshes the screens; tapping one (app in the
 * background or closed) opens that khata, or that complaint.
 */
function usePushHandling() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { markDataChanged, refreshUnread } = useCustomerSession();
  const { showToast } = useToast();

  useEffect(() => {
    const openKhata = (push: KhataPush) => {
      markDataChanged();
      refreshUnread();
      if (push.complaintRef) navigation.navigate('ComplaintDetails', { ref: push.complaintRef });
      else if (push.khataId) navigation.navigate('CustomerKhata', { khataId: push.khataId });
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
      <Stack.Screen component={CustomerUpdatesScreen} name="CustomerUpdates" />
      <Stack.Screen component={CustomerLanguageScreen} name="CustomerLanguage" />
      <Stack.Screen component={CustomerPhoneScreen} name="CustomerPhone" />
      <Stack.Screen component={CustomerLocationScreen} name="CustomerLocation" />
      <Stack.Screen component={CustomerPayScreen} name="CustomerPay" />
      <Stack.Screen component={CustomerPaymentsScreen} name="CustomerPayments" />
      <Stack.Screen component={CustomerScoreScreen} name="CustomerScore" />
      <Stack.Screen component={CustomerKycScreen} name="CustomerKyc" />
      <Stack.Screen component={CustomerTransactionDetailsScreen} name="TransactionDetails" />
      <Stack.Screen component={CustomerReportProblemScreen} name="ReportProblem" />
      <Stack.Screen component={CustomerComplaintDetailsScreen} name="ComplaintDetails" />
      <Stack.Screen component={CustomerComplaintsScreen} name="CustomerComplaints" />
    </Stack.Navigator>
  );
}
