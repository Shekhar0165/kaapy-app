import type { Shop, ShopAddress } from '../api/shop';

/** Indian PIN code: six digits, never starting with 0 (same rule as the backend). */
export const PINCODE_PATTERN = /^[1-9][0-9]{5}$/;

/** Same check as the backend's NoHtml validator. */
export function containsHtml(value: string): boolean {
  return /<\/?[a-z][^>]*>/i.test(value);
}

/** "12 Main Bazaar Road, Near Hanuman Mandir, New Delhi, Delhi 110001" */
export function formatAddress(address: ShopAddress): string {
  return [address.line1, address.line2, address.city, `${address.state} ${address.pincode}`]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(', ');
}

/** The structured address if saved, else the old free-text one, else null. */
export function shopAddressSummary(shop: Shop): string | null {
  if (shop.address) return formatAddress(shop.address);
  return shop.legacyAddress;
}
