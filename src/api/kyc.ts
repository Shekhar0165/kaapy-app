import type { AxiosRequestConfig } from 'axios';

import { apiRequest } from './client';

/** Aadhaar KYC, shared by the shop (src/api) and customer (src/customer/api) sides. */

export type KycStatus = 'none' | 'pending_review' | 'verified' | 'rejected';
export type KycImageKind = 'front' | 'back' | 'selfie';

export type KycView = {
  status: KycStatus;
  /** KYC is needed now for withdrawals / bank details (shops) or Kaapy credit (customers). */
  required: boolean;
  /** False when the server isn't set up for KYC yet. */
  available: boolean;
  /** Only the last 4 digits ever reach the app. */
  aadhaarLast4: string | null;
  nameOnCard: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  /** not_aadhaar, unreadable, masked_number, invalid_number, numbers_differ, rejected_by_staff. */
  rejectCode: string | null;
  /** Staff's own words when rejected_by_staff. */
  rejectReason: string | null;
};

/** A photo picked in the app (a file:// or content:// uri). */
export type KycPhoto = { uri: string; type?: string | null; fileName?: string | null };

/** Gemini reads the card on the server: give it time. */
const SUBMIT_TIMEOUT_MS = 120_000;

/** Multipart body with one file per kind (front, back and selfie). */
export function kycUploadRequest(photos: Partial<Record<KycImageKind, KycPhoto>>): AxiosRequestConfig {
  const form = new FormData();
  for (const [kind, photo] of Object.entries(photos)) {
    if (!photo) continue;
    const type = photo.type || 'image/jpeg';
    const extension = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
    // React Native's FormData takes { uri, type, name } for files.
    form.append(kind, { name: `${kind}.${extension}`, type, uri: photo.uri } as unknown as Blob);
  }
  return {
    data: form,
    headers: { 'Content-Type': 'multipart/form-data' },
    method: 'POST',
    timeout: SUBMIT_TIMEOUT_MS,
    // Keep the FormData as is (the default would turn it into JSON).
    transformRequest: (body) => body,
  };
}

export const fetchShopKyc = () => apiRequest<KycView>('/shops/me/kyc');

/** Errors: 409 aadhaar_already_used / kyc_pending / kyc_already_verified, 429 kyc_too_many_attempts, 503 kyc_unavailable. */
export const submitShopKyc = (photos: { front: KycPhoto; back: KycPhoto }) =>
  apiRequest<KycView>('/shops/me/kyc', kycUploadRequest(photos));
