import { apiRequest } from './client';

export type Coordinates = { lat: number; lng: number };

export type ShopAddress = {
  line1: string;
  /** Area or landmark. */
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  source: 'gps' | 'manual';
  location?: Coordinates;
};

export type Shop = {
  id: string;
  shopName: string;
  fullName: string;
  gmail: string;
  isGmailVerify: boolean;
  provider: 'google' | 'gamil';
  /** False for Google-only accounts. */
  hasPassword: boolean;
  address: ShopAddress | null;
  /** Free-text address from registration, shown until a structured one is saved. */
  legacyAddress: string | null;
  /** The shop's language (also used for customer messages when messageLanguage is 'app'). */
  language?: string;
  settings?: ShopSettings;
};

/** Message settings, applied by the server when an entry is saved. */
export type ShopSettings = {
  /** 'en': English messages (cheapest). 'app': messages in the shop's language. */
  messageLanguage: 'en' | 'app';
  notifyCustomers: boolean;
  emailFallback: boolean;
  includeNote: boolean;
};

export type ShopSettingsUpdate = Partial<ShopSettings> & { language?: string };

export type AddressSuggestion = {
  line1: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
};

export function fetchMyShop(): Promise<Shop> {
  return apiRequest<Shop>('/shops/me');
}

export function updateShopName(shopName: string): Promise<Shop> {
  return apiRequest<Shop>('/shops/me', { data: { shopName }, method: 'PATCH' });
}

/** Changes any of language, messageLanguage, notifyCustomers, emailFallback, includeNote. */
export function updateShopSettings(update: ShopSettingsUpdate): Promise<Shop> {
  return apiRequest<Shop>('/shops/me/settings', { data: update, method: 'PATCH' });
}

export function saveShopAddress(address: ShopAddress): Promise<Shop> {
  return apiRequest<Shop>('/shops/me/address', { data: address, method: 'PUT' });
}

export function reverseGeocode(coordinates: Coordinates): Promise<AddressSuggestion> {
  return apiRequest<AddressSuggestion>('/shops/me/address/reverse-geocode', {
    data: coordinates,
    method: 'POST',
    timeout: 12000,
  });
}
