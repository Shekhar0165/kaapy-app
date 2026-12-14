import type { ShopCustomerCredit } from '../api/customers';

export type SpendCheck = {
  /** What the customer can spend on udhaar now (paise). */
  canSpend: number;
  /** The biggest "You gave" entry possible now: canSpend plus any advance at this shop. */
  maxEntry: number;
  /** The amount typed is more than maxEntry. */
  over: boolean;
};

/**
 * The same rule the server applies to a "You gave" entry: an advance at this
 * shop is used up first, then what the customer can spend. Only for
 * customers with the Kaapy app (a credit object); others have no limit.
 */
export function checkSpend(credit: ShopCustomerCredit, balance: number, amount: number | null): SpendCheck {
  const canSpend = Math.max(0, credit.available);
  const maxEntry = canSpend + Math.max(0, -balance);
  return { canSpend, maxEntry, over: amount !== null && amount > maxEntry };
}
