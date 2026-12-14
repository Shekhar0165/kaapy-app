import { Platform } from 'react-native';
import RazorpayCheckout, { type RazorpayFailure } from 'react-native-razorpay';

import type { PaymentOrder } from '../customer/api';
import { palette } from '../theme/theme';

/** What Checkout returns on success; the server checks the signature (POST /customer/payments/verify). */
export type CheckoutResult = { razorpayPaymentId: string; orderId: string; signature: string };

/**
 * Checkout did not finish. cancelled: the customer closed it (nothing to
 * show); failed: the payment failed or Checkout could not open.
 */
export class CheckoutError extends Error {
  constructor(
    readonly reason: 'cancelled' | 'failed',
    readonly code: number | null,
    description: string,
  ) {
    super(description || reason);
    this.name = 'CheckoutError';
  }
}

// Razorpay's "closed by the customer" code differs by platform (Android 0, iOS 2).
const CANCEL_CODE = Platform.OS === 'android' ? 0 : 2;

function isCancel(failure: RazorpayFailure): boolean {
  if (failure.code === CANCEL_CODE) return true;
  // Newer SDKs put a JSON error with reason "payment_cancelled" in the description.
  return /cancel/i.test(failure.description ?? '');
}

/** Opens Razorpay Checkout for a Kaapy order; resolves with what /verify needs. */
export async function openCheckout(order: PaymentOrder): Promise<CheckoutResult> {
  let data;
  try {
    data = await RazorpayCheckout.open({
      amount: order.amount,
      currency: order.currency,
      description: order.description,
      key: order.keyId,
      name: order.name,
      order_id: order.orderId,
      prefill: {
        email: order.prefill.email,
        ...(order.prefill.contact ? { contact: order.prefill.contact } : {}),
      },
      theme: { color: palette.accent },
    });
  } catch (error) {
    const failure = (error ?? {}) as RazorpayFailure;
    const code = typeof failure.code === 'number' ? failure.code : null;
    throw new CheckoutError(isCancel(failure) ? 'cancelled' : 'failed', code, failure.description ?? '');
  }
  if (!data?.razorpay_payment_id || !data.razorpay_signature) {
    throw new CheckoutError('failed', null, 'incomplete_response');
  }
  return {
    orderId: data.razorpay_order_id ?? order.orderId,
    razorpayPaymentId: data.razorpay_payment_id,
    signature: data.razorpay_signature,
  };
}
