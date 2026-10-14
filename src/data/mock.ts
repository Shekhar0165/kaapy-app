import type { ShopDetails } from './types';

// Shown on the Customers screen only before the logged-in shop has loaded
// (and in isolated renders/tests). All other data comes from the API.
export const SAMPLE_SHOP: ShopDetails = {
  shopName: 'Sharma General Store',
  gmail: 'shop@gmail.com',
  address: null,
  isVerified: true,
};
