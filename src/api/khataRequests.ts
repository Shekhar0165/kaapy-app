import { apiRequest } from './client';

/** What the shop's QR code holds: kaapy://shop/<code>. The code never changes. */
export type ShopQr = { code: string; value: string };

export type ShopKhataRequest = {
  id: string;
  /** The customer's own name, if they set one. */
  name: string | null;
  /** Their verified mobile number. */
  phone: string;
  source: 'qr' | 'app';
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  khataId: string | null;
};

export type ShopKhataRequestList = { items: ShopKhataRequest[]; pendingCount: number };

export function fetchShopQr(): Promise<ShopQr> {
  return apiRequest<ShopQr>('/shops/me/qr');
}

/** Requests waiting for an answer, newest first. */
export function fetchKhataRequests(): Promise<ShopKhataRequestList> {
  return apiRequest<ShopKhataRequestList>('/khata-requests', { params: { status: 'pending' } });
}

/** Opens the khata. `name` is required when the customer has none (400 name_required). */
export function acceptKhataRequest(id: string, name?: string): Promise<{ request: ShopKhataRequest; customerId: string }> {
  return apiRequest(`/khata-requests/${encodeURIComponent(id)}/accept`, { data: name ? { name } : {}, method: 'POST' });
}

export function declineKhataRequest(id: string): Promise<ShopKhataRequest> {
  return apiRequest<ShopKhataRequest>(`/khata-requests/${encodeURIComponent(id)}/decline`, { method: 'POST' });
}

const listeners = new Set<() => void>();

/** Tells the Customers tab that a request was answered (its count changed). */
export function onKhataRequestsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitKhataRequestsChanged(): void {
  listeners.forEach((listener) => listener());
}
