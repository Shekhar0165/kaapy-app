import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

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
  /**
   * Shop money screens, over whichever tab opened them (Back returns there):
   * withdraw the Kaapy balance (online and wallet payments) to the bank account,
   */
  Withdraw: undefined;
  /** where withdrawals are paid (fromWithdraw: go back to Withdraw once saved), */
  BankAccount: { fromWithdraw?: boolean } | undefined;
  /** and Aadhaar KYC (needed for bank details and withdrawals). */
  Kyc: undefined;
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
  /** Aadhaar KYC: front, back and a selfie (needed to turn on Kaapy credit). */
  CustomerKyc: undefined;
  /** What shops added to the customer's khatas (opened from the bell). */
  CustomerUpdates: undefined;
  /**
   * One record's details by its short ID (KP-XXXX-XXXX / WD-XXXX-XXXX), in the
   * shop's and the customer's stacks. fromKhata: opened from that khata, so no "Open khata".
   */
  TransactionDetails: { ref: string; fromKhata?: boolean };
  /** Complain about the record with this ref (both stacks): the customer picks the shop or Kaapy; shops send to Kaapy. */
  ReportProblem: { ref: string };
  /** One complaint (CP-XXXX-XXXX) and its replies, in both stacks. */
  ComplaintDetails: { ref: string };
  /** The customer's complaints, newest first (from Account). */
  CustomerComplaints: undefined;
  /** The shop's complaints: from customers (to answer) and those it sent to Kaapy. */
  ShopComplaints: undefined;
};

/** The customer's dashboard. */
export type CustomerTabParamList = {
  /** Every Kaapy shop, nearest first. */
  Shops: undefined;
  /** The customer's own khatas. */
  Khatas: undefined;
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

/**
 * In both tab stacks, so Home and Profile open it without leaving their tab
 * (Back returns there).
 */
type ShopSetupParamList = {
  /** The shop's QR code, for customers to scan. */
  ShopQr: undefined;
};

export type ProfileStackParamList = ShopSetupParamList & {
  ProfileHome: undefined;
  EditShop: undefined;
  ShopAddress: undefined;
  ChangePassword: undefined;
  Settings: undefined;
  SettingsLanguage: undefined;
  Licenses: undefined;
};

export type CustomersStackParamList = ShopSetupParamList & {
  Home: undefined;
  /** Customers asking for a khata: accept or decline. */
  KhataRequests: undefined;
  Ledger: { customerId: string };
  AddEntry: { customerId: string; type: EntryType };
};

/** The signed-in shop's tabs, inside the root stack (which holds Withdraw, BankAccount and Kyc). */
type ShopTabProps = CompositeScreenProps<BottomTabScreenProps<MainTabParamList>, NativeStackScreenProps<RootStackParamList>>;

/** A screen in the Customers tab's stack: can also open the root stack's screens. */
export type CustomersScreenProps<Screen extends keyof CustomersStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<CustomersStackParamList, Screen>,
  ShopTabProps
>;

/** A screen in the Profile tab's stack: can also open the root stack's screens. */
export type ProfileScreenProps<Screen extends keyof ProfileStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<ProfileStackParamList, Screen>,
  ShopTabProps
>;

/** A tab screen itself (Balance, History): can also open the root stack's screens. */
export type MainTabScreenProps<Screen extends keyof MainTabParamList> = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, Screen>,
  NativeStackScreenProps<RootStackParamList>
>;
