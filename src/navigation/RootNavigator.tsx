import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

import { BrandLoader } from '../animations/AppIntro';
import { useAuth } from '../auth';
import { CustomTabBar } from '../components/CustomTabBar';
import { AddEntryScreen } from '../screens/AddEntryScreen';
import { BalanceScreen } from '../screens/BalanceScreen';
import { ChangePasswordScreen } from '../screens/ChangePasswordScreen';
import { EditShopScreen } from '../screens/EditShopScreen';
import { ForgotPasswordScreen } from '../screens/ForgotPasswordScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LedgerScreen } from '../screens/LedgerScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { PermissionsIntroScreen } from '../screens/PermissionsIntroScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { ResetPasswordScreen } from '../screens/ResetPasswordScreen';
import {
  AddressSetupScreen,
  ShopAddressScreen,
} from '../screens/ShopAddressScreen';
import { VerifyGmailScreen } from '../screens/VerifyGmailScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { useCustomerSession } from '../customer/CustomerSession';
import { CustomerLoginScreen } from '../screens/customer/CustomerLoginScreen';
import { CustomerRegisterScreen } from '../screens/customer/CustomerRegisterScreen';
import { RoleSelectScreen } from '../screens/RoleSelectScreen';
import { CustomerNavigator } from './CustomerNavigator';
import { ShopProvider, useShop } from '../shop/ShopProvider';
import { palette } from '../theme/theme';
import type {
  CustomersStackParamList,
  MainTabParamList,
  ProfileStackParamList,
  RootStackParamList,
} from './types';
import { LanguagePickerScreen, LanguageSelectScreen } from '../screens/LanguageScreens';
import { LicensesScreen } from '../screens/LicensesScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { KhataRequestsScreen } from '../screens/KhataRequestsScreen';
import { ShopQrScreen } from '../screens/ShopQrScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { BankAccountScreen } from '../screens/BankAccountScreen';
import { WithdrawScreen } from '../screens/WithdrawScreen';
import { ShopKycScreen } from '../screens/KycScreen';
import { ShopTransactionDetailsScreen } from '../screens/TransactionDetailsScreen';
import { ShopReportProblemScreen } from '../screens/ReportProblemScreen';
import { ShopComplaintDetailsScreen } from '../screens/ComplaintDetailsScreen';
import { ShopComplaintsScreen } from '../screens/ComplaintsScreen';
import { isEnabledLanguage } from '../i18n/languages';
import { applyLanguage, initLanguage, isLanguageChosen } from '../i18n/useLanguage';
import { initTextSize } from '../theme/textSize';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();
const CustomersStack = createNativeStackNavigator<CustomersStackParamList>();
const ProfileStack = createNativeStackNavigator<ProfileStackParamList>();

// Screens slide in from the right (native, so it costs no JS frames); back swipes follow the finger.
const stackOptions = {
  animation: 'slide_from_right',
  animationDuration: 280,
  contentStyle: { backgroundColor: palette.background },
  fullScreenGestureEnabled: true,
  headerShown: false,
} as const;

function renderCustomTabBar(props: BottomTabBarProps) {
  return <CustomTabBar {...props} />;
}

function CustomersNavigator() {
  return (
    <CustomersStack.Navigator screenOptions={stackOptions}>
      <CustomersStack.Screen name="Home" component={HomeScreen} />
      <CustomersStack.Screen name="KhataRequests" component={KhataRequestsScreen} />
      <CustomersStack.Screen name="Ledger" component={LedgerScreen} />
      <CustomersStack.Screen name="AddEntry" component={AddEntryScreen} />
      <CustomersStack.Screen name="ShopQr" component={ShopQrScreen} />
    </CustomersStack.Navigator>
  );
}

function ProfileNavigator() {
  return (
    <ProfileStack.Navigator screenOptions={stackOptions}>
      <ProfileStack.Screen name="ProfileHome" component={ProfileScreen} />
      <ProfileStack.Screen name="EditShop" component={EditShopScreen} />
      <ProfileStack.Screen name="ShopAddress" component={ShopAddressScreen} />
      <ProfileStack.Screen
        name="ChangePassword"
        component={ChangePasswordScreen}
      />
      <ProfileStack.Screen name="Settings" component={SettingsScreen} />
      <ProfileStack.Screen name="ShopQr" component={ShopQrScreen} />
      <ProfileStack.Screen name="SettingsLanguage" component={LanguagePickerScreen} />
      <ProfileStack.Screen name="Licenses" component={LicensesScreen} />
    </ProfileStack.Navigator>
  );
}

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        animation: 'shift',
        headerShown: false,
        sceneStyle: { backgroundColor: palette.background },
      }}
      tabBar={renderCustomTabBar}
    >
      <Tab.Screen name="Customers" component={CustomersNavigator} />
      <Tab.Screen name="Balance" component={BalanceScreen} />
      <Tab.Screen name="History" component={HistoryScreen} />
      <Tab.Screen name="Profile" component={ProfileNavigator} />
    </Tab.Navigator>
  );
}

function Loading() {
  return (
    <View style={styles.loading}>
      <BrandLoader />
    </View>
  );
}

/**
 * Logged in. A shop with no address at all (nothing structured and no old
 * free-text address) is asked for it before Home. Decided from the shop data
 * on every launch; existing shops can skip it for the rest of the session.
 */
function SignedInNavigator() {
  const { shop, status } = useShop();
  const { addressSkipped } = useAuth();
  useRestoreShopLanguage(shop?.language);

  if (status === 'loading') return <Loading />;

  const hasNoAddress = Boolean(shop && !shop.address && !shop.legacyAddress);
  const needsAddress =
    status === 'ready' && hasNoAddress && !addressSkipped;

  return (
    <Stack.Navigator screenOptions={stackOptions}>
      {needsAddress ? (
        <Stack.Screen name="AddressSetup" component={AddressSetupScreen} />
      ) : (
        <>
          <Stack.Screen name="MainTabs" component={MainTabs} />
          {/* Over whichever tab opened them; Back returns there. */}
          <Stack.Screen name="Withdraw" component={WithdrawScreen} />
          <Stack.Screen name="BankAccount" component={BankAccountScreen} />
          <Stack.Screen name="Kyc" component={ShopKycScreen} />
          <Stack.Screen name="TransactionDetails" component={ShopTransactionDetailsScreen} />
          <Stack.Screen name="ReportProblem" component={ShopReportProblemScreen} />
          <Stack.Screen name="ComplaintDetails" component={ShopComplaintDetailsScreen} />
          <Stack.Screen name="ShopComplaints" component={ShopComplaintsScreen} />
        </>
      )}
    </Stack.Navigator>
  );
}

/**
 * After login on a phone where nobody has picked a language yet, use the
 * language saved on the shop (e.g. after reinstalling). English on the server
 * is only the default, so it does not override the phone's language.
 */
function useRestoreShopLanguage(serverLanguage: string | undefined) {
  useEffect(() => {
    if (!serverLanguage || serverLanguage === 'en' || !isEnabledLanguage(serverLanguage)) return;
    isLanguageChosen().then((chosen) => {
      if (!chosen) applyLanguage(serverLanguage, { chosen: true });
    });
  }, [serverLanguage]);
}

/** Shops, once per phone: why each permission is needed, then on to Register or Login. */
function PermissionsIntroRoute({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'PermissionsIntro'>) {
  const { next } = route.params;
  const done = useCallback(() => navigation.replace(next), [navigation, next]);
  return <PermissionsIntroScreen onDone={done} />;
}

export function RootNavigator() {
  const { status } = useAuth();
  const customer = useCustomerSession();
  const [isLanguageDone, setIsLanguageDone] = useState<boolean | null>(null);

  useEffect(() => {
    // Saved (or the phone's) language and text size are applied before anything shows.
    Promise.all([initLanguage(), initTextSize()]).then(([language]) => setIsLanguageDone(language.chosen));
  }, []);

  const finishLanguage = useCallback(() => setIsLanguageDone(true), []);
  const renderLanguage = useCallback(
    () => <LanguageSelectScreen onDone={finishLanguage} />,
    [finishLanguage],
  );

  if (status === 'loading' || customer.status === 'loading' || isLanguageDone === null) {
    return <Loading />;
  }

  if (status === 'authenticated') {
    return (
      <ShopProvider>
        <SignedInNavigator />
      </ShopProvider>
    );
  }

  if (customer.status === 'authenticated') {
    return <CustomerNavigator />;
  }

  // Signed out: Welcome has only Create account and Log in; the next screen asks
  // shop or customer, then that account's sign-up or log-in screens.
  return (
    <Stack.Navigator screenOptions={stackOptions}>
      {isLanguageDone ? null : <Stack.Screen name="LanguageSelect">{renderLanguage}</Stack.Screen>}
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="RoleSelect" component={RoleSelectScreen} />
      <Stack.Screen name="PermissionsIntro" component={PermissionsIntroRoute} />
      <Stack.Screen name="Register" component={RegisterScreen} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="VerifyGmail" component={VerifyGmailScreen} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
      <Stack.Screen name="CustomerRegister" component={CustomerRegisterScreen} />
      <Stack.Screen name="CustomerLogin" component={CustomerLoginScreen} />
      <Stack.Screen name="LanguagePicker" component={LanguagePickerScreen} />
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  loading: {
    alignItems: 'center',
    backgroundColor: palette.background,
    flex: 1,
    justifyContent: 'center',
  },
});
