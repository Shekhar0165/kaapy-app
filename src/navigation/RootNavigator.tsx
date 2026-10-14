import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

import { useAuth } from '../auth';
import { CustomTabBar } from '../components/CustomTabBar';
import { SimPickerHost } from '../components/SimPickerHost';
import { AddCustomerScreen } from '../screens/AddCustomerScreen';
import { AddEntryScreen } from '../screens/AddEntryScreen';
import { BalanceScreen } from '../screens/BalanceScreen';
import { ChangePasswordScreen } from '../screens/ChangePasswordScreen';
import { ContactPickerScreen } from '../screens/ContactPickerScreen';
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
import { isPermissionsIntroDone } from '../services/permissions';
import { SmsNotifierRunner } from '../services/SmsNotifierRunner';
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
import { isEnabledLanguage } from '../i18n/languages';
import { applyLanguage, initLanguage, isLanguageChosen } from '../i18n/useLanguage';
import { initTextSize } from '../theme/textSize';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();
const CustomersStack = createNativeStackNavigator<CustomersStackParamList>();
const ProfileStack = createNativeStackNavigator<ProfileStackParamList>();

const stackOptions = {
  contentStyle: { backgroundColor: palette.background },
  headerShown: false,
} as const;

function renderCustomTabBar(props: BottomTabBarProps) {
  return <CustomTabBar {...props} />;
}

function CustomersNavigator() {
  return (
    <CustomersStack.Navigator screenOptions={stackOptions}>
      <CustomersStack.Screen name="Home" component={HomeScreen} />
      <CustomersStack.Screen name="AddCustomer" component={AddCustomerScreen} />
      <CustomersStack.Screen
        name="ContactPicker"
        component={ContactPickerScreen}
      />
      <CustomersStack.Screen name="Ledger" component={LedgerScreen} />
      <CustomersStack.Screen name="AddEntry" component={AddEntryScreen} />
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
      <ProfileStack.Screen name="SettingsLanguage" component={LanguagePickerScreen} />
      <ProfileStack.Screen name="Licenses" component={LicensesScreen} />
    </ProfileStack.Navigator>
  );
}

function MainTabs() {
  return (
    <>
      <SmsNotifierRunner />
      <SimPickerHost />
      <Tab.Navigator
        screenOptions={{
          animation: 'fade',
          headerShown: false,
          sceneStyle: { backgroundColor: palette.background },
        }}
        tabBar={renderCustomTabBar}
      >
        <Tab.Screen name="Customers" component={CustomersNavigator} />
        <Tab.Screen name="Balance" component={BalanceScreen} />
        <Tab.Screen name="Profile" component={ProfileNavigator} />
      </Tab.Navigator>
    </>
  );
}

function Loading() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={palette.accent} size="large" />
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
        <Stack.Screen name="MainTabs" component={MainTabs} />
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

export function RootNavigator() {
  const { status } = useAuth();
  const [isIntroDone, setIsIntroDone] = useState<boolean | null>(null);
  const [isLanguageDone, setIsLanguageDone] = useState<boolean | null>(null);

  useEffect(() => {
    // Saved (or the phone's) language and text size are applied before anything shows.
    Promise.all([isPermissionsIntroDone(), initLanguage(), initTextSize()]).then(([introDone, language]) => {
      setIsIntroDone(introDone);
      setIsLanguageDone(language.chosen);
    });
  }, []);

  const finishIntro = useCallback(() => setIsIntroDone(true), []);
  const renderIntro = useCallback(
    () => <PermissionsIntroScreen onDone={finishIntro} />,
    [finishIntro],
  );
  const finishLanguage = useCallback(() => setIsLanguageDone(true), []);
  const renderLanguage = useCallback(
    () => <LanguageSelectScreen onDone={finishLanguage} />,
    [finishLanguage],
  );

  if (status === 'loading' || isIntroDone === null || isLanguageDone === null) return <Loading />;

  if (status === 'authenticated') {
    return (
      <ShopProvider>
        <SignedInNavigator />
      </ShopProvider>
    );
  }

  return (
    <Stack.Navigator screenOptions={stackOptions}>
      {/* Fresh install: language first, then why each permission is needed, then Welcome. */}
      {isLanguageDone ? null : <Stack.Screen name="LanguageSelect">{renderLanguage}</Stack.Screen>}
      {isIntroDone ? null : (
        <Stack.Screen name="PermissionsIntro">{renderIntro}</Stack.Screen>
      )}
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
      <Stack.Screen name="Register" component={RegisterScreen} />
      <Stack.Screen name="VerifyGmail" component={VerifyGmailScreen} />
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
