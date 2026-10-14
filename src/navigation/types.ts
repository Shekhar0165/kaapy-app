import type { NavigatorScreenParams } from '@react-navigation/native';

import type { EntryType } from '../theme/theme';

export type RootStackParamList = {
  /** First launch only: pick the app language, before everything else. */
  LanguageSelect: undefined;
  /** The same list, opened from the Welcome screen's language chip. */
  LanguagePicker: undefined;
  PermissionsIntro: undefined;
  Welcome: undefined;
  Login: undefined;
  ForgotPassword: undefined;
  ResetPassword: { gmail: string };
  /** `gmail` pre-fills the form ("Edit email" from the code screen). */
  Register: { gmail?: string } | undefined;
  /** `resendInSeconds`: how long until "Resend code" works (a code was just sent). */
  VerifyGmail: { gmail: string; resendInSeconds?: number; fromLogin?: boolean };
  AddressSetup: undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
};

export type MainTabParamList = {
  Customers: NavigatorScreenParams<CustomersStackParamList> | undefined;
  Balance: undefined;
  Profile: NavigatorScreenParams<ProfileStackParamList> | undefined;
};

export type ProfileStackParamList = {
  ProfileHome: undefined;
  EditShop: undefined;
  ShopAddress: undefined;
  ChangePassword: undefined;
  Settings: undefined;
  SettingsLanguage: undefined;
  Licenses: undefined;
};

export type CustomersStackParamList = {
  Home: undefined;
  /** Set when returning from the contact picker: a picked contact, or a switch to manual entry. */
  AddCustomer:
    | { contact?: { name: string; phone: string; email?: string }; manual?: boolean }
    | undefined;
  ContactPicker: undefined;
  Ledger: { customerId: string };
  AddEntry: { customerId: string; type: EntryType };
};
