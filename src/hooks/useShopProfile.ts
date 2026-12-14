import { SAMPLE_SHOP } from '../data/mock';
import type { ShopDetails } from '../data/types';
import { useOptionalShop } from '../shop/ShopProvider';
import { shopAddressSummary } from '../utils/address';
import { t } from '../i18n';

// Shown in the Home header and message previews before the shop has loaded.

/**
 * Display-friendly shop details for the Customers screens. Reads the shop store;
 * outside ShopProvider (isolated renders and tests) it falls back to the sample.
 */
export function useShopProfile(): ShopDetails {
  const store = useOptionalShop();
  if (!store) return SAMPLE_SHOP;

  const { shop } = store;
  if (!shop) {
    return { ...SAMPLE_SHOP, address: null, gmail: '', shopName: t('profile.yourShop') };
  }

  return {
    address: shopAddressSummary(shop),
    gmail: shop.gmail,
    isVerified: shop.isGmailVerify,
    shopName: shop.shopName,
  };
}
