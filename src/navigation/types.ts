import type { NavigatorScreenParams } from '@react-navigation/native';

import type { EntryType } from '../theme/theme';

/** Which kind of account an auth screen works on. Shop and customer accounts are separate. */
export type AccountKind = 'shop' | 'customer';

/** What the owner tapped on Welcome. */
export type AuthIntent = 'signup' | 'login';

export type RootStackParamList = {
  /** First launch only: pick the app language, before everything else. */
  LanguageSelect: undefined;
  /** The same list, opened from the Welcome screen's language chip. */
  LanguagePicker: undefined;
  /** After Create account or Log in on Welcome: a shop or a customer account? */
  RoleSelect: { intent: AuthIntent };
  /** Shops only, once per phone: why each permission is needed, then `next`. */
  PermissionsIntro: { next: 'Register' | 'Login' };
  Welcome: undefined;
  Login: undefined;
  /** `account` customer: the customer account's password (shop when left out). */
  ForgotPassword: { account?: AccountKind } | undefined;
  ResetPassword: { gmail: string; account?: AccountKind };
  /** `gmail` pre-fills the form ("Edit email" from the code screen). */
  Register: { gmail?: string } | undefined;
  /** `resendInSeconds`: how long until "Resend code" works (a code was just sent). */
  VerifyGmail: { gmail: string; resendInSeconds?: number; fromLogin?: boolean; account?: AccountKind };
  AddressSetup: undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  /** Customer log in: Continue with Google, or email and password. */
  CustomerLogin: undefined;
  /** Customer sign-up: Continue with Google, or name, email and password (then the emailed code). */
  CustomerRegister: { email?: string } | undefined;
  CustomerTabs: NavigatorScreenParams<CustomerTabParamList> | undefined;
  /** One shop's khata, read-only. */
  CustomerKhata: { khataId: string };
  /** A shop's page: address, distance, the customer's khata there, or Request khata. */
  CustomerShop: { shopId: string };
  /** Scan a shop's QR code to ask it for a khata. */
  CustomerScan: undefined;
  CustomerLanguage: undefined;
  /** Add (or, with change, replace) the customer's mobile number, confirmed by an SMS code. */
  CustomerPhone: { change?: boolean } | undefined;
  /** Share (or update) the customer's location. firstTime: offered once after sign-in, with Not now. */
  CustomerLocation: { firstTime?: boolean } | undefined;
  /** Pay Kaapy online (Razorpay): clears Kaapy debt, then shops oldest first; the rest goes to the wallet. */
  CustomerPay: undefined;
  /** The customer's online payments, newest first. */
  CustomerPayments: undefined;
  /** The customer's Kaapy score: how it works, this month's statement and its history. */
  CustomerScore: undefined;
};

/** The customer's dashboard. */
export type CustomerTabParamList = {
  /** Every Kaapy shop, nearest first. */
  Shops: undefined;
  /** The customer's own khatas. */
  Khatas: undefined;
  Updates: undefined;
  /** Every money movement, newest first. */
  History: undefined;
  Account: undefined;
};

export type MainTabParamList = {
  Customers: NavigatorScreenParams<CustomersStackParamList> | undefined;
  Balance: undefined;
  /** Every money movement, newest first. */
  History: undefined;
  Profile: NavigatorScreenParams<ProfileStackParamList> | undefined;
};

export type ProfileStackParamList = {
  ProfileHome: undefined;
  EditShop: undefined;
  ShopAddress: undefined;
  ChangePassword: undefined;
  Settings: undefined;
  /** The shop's QR code, for customers to scan. */
  ShopQr: undefined;
  /** Where withdrawals are paid. fromWithdraw: go back to Withdraw once saved. */
  BankAccount: { fromWithdraw?: boolean } | undefined;
  /** Withdraw the Kaapy balance (online and wallet payments) to the bank account. */
  Withdraw: undefined;
  SettingsLanguage: undefined;
  Licenses: undefined;
};

export type CustomersStackParamList = {
  Home: undefined;
  /** Customers asking for a khata: accept or decline. */
  KhataRequests: undefined;
  Ledger: { customerId: string };
  AddEntry: { customerId: string; type: EntryType };
};
