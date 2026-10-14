import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type SmsSendResult = {
  /** One of the smsResult values the backend accepts. */
  result: string;
  /**
   * 0 on success. Otherwise the raw SmsManager result code (1-138), or one of
   * Kaapy's own codes for checks done before Android was asked (900-999):
   * 900 SEND_SMS not granted, 901 invalid number, 902 SMS blocked by the system
   * (app-op / restricted settings), 903 no usable SIM subscription,
   * 904 unexpected exception, 905 timeout, 906 SIM not ready, 907 no SIM,
   * 908 airplane mode.
   */
  errorCode: number;
};

export type ActiveSim = {
  subscriptionId: number;
  /** 0-based SIM slot; shown to people as "SIM 1", "SIM 2". */
  slotIndex: number;
  carrierName: string;
};

export type SimInventory = {
  /** False when READ_PHONE_STATE is not granted (the list is then empty). */
  canList: boolean;
  sims: ActiveSim[];
  /** The phone's default SMS subscription, or -1 ("ask every time" / none). */
  defaultSmsSubscriptionId: number;
};

/**
 * Sends one SMS from a chosen SIM subscription (Android only). sendSms never
 * rejects. Delivery reports, when they arrive, are emitted as
 * "KaapySmsDelivered" with { requestId }.
 */
export interface Spec extends TurboModule {
  sendSms(
    phone: string,
    text: string,
    requestId: string,
    subscriptionId: number,
  ): Promise<SmsSendResult>;
  getActiveSims(): Promise<SimInventory>;
  // Required by NativeEventEmitter.
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

// `get`, not `getEnforcing`: the module does not exist on iOS.
export default TurboModuleRegistry.get<Spec>('KaapySms');
