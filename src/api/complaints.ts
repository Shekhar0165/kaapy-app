import { apiRequest } from './client';
import { parseApiError } from './errors';
import type { RecordSource } from './history';

/**
 * Complaints about one record (an entry, an online payment, a withdrawal or a
 * cash-out). Customers send them to the shop (khata entries only) or to Kaapy;
 * shops send them to Kaapy only. The shop answers what customers send it;
 * Kaapy's team answers the rest. Amounts in paise, times as ISO strings.
 */

/** wrong_amount, not_mine, payment_missing, withdrawal_missing, other. */
export type ComplaintReason = 'wrong_amount' | 'not_mine' | 'payment_missing' | 'withdrawal_missing' | 'other';
/** open and in_review are still open; resolved and rejected are closed. */
export type ComplaintStatus = 'open' | 'in_review' | 'resolved' | 'rejected';
export type ComplaintRecipient = 'shop' | 'kaapy';
export type ComplaintParty = 'customer' | 'shop';
export type ComplaintAuthor = ComplaintParty | 'kaapy';

export type ComplaintReply = { by: ComplaintAuthor; text: string; at: string };

export type Complaint = {
  /** CP-XXXX-XXXX. */
  ref: string;
  /** The record it is about (KP-… / WD-…). */
  recordRef: string;
  recordSource: RecordSource;
  /** Saved when it was sent; type for entries. */
  recordSummary: { type?: string; amount: number; at: string };
  raisedBy: ComplaintParty;
  sentTo: ComplaintRecipient;
  reason: ComplaintReason;
  message: string | null;
  status: ComplaintStatus;
  /** Oldest first. */
  replies: ComplaintReply[];
  /** The record's shop; null for an online payment (it can span shops). */
  shop: { id: string; name: string } | null;
  /** Shop viewer: the name the shop saved for the customer. Null for the customer themselves. */
  customer: { name: string } | null;
  /** The complaint to the shop this one was sent on from (CP-…). */
  escalatedFrom: string | null;
  /** The complaint to Kaapy this one was sent on to (CP-…). */
  escalatedTo: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};

export type ComplaintPage = { items: Complaint[]; nextCursor: string | null };

/** What record details carry about the viewer's complaints on that record. */
export type RecordComplaint = { ref: string; sentTo: ComplaintRecipient; status: ComplaintStatus; raisedBy: ComplaintParty };

/** Most messages and replies the server keeps. */
export const COMPLAINT_TEXT_MAX = 500;
/** New complaints a customer or shop may send per day (India time). */
export const COMPLAINTS_PER_DAY = 5;

export function isComplaintOpen(status: ComplaintStatus): boolean {
  return status === 'open' || status === 'in_review';
}

/**
 * The complaint a 409 points at: complaint_exists (one is still open about this
 * record) and complaint_escalated (already sent on to Kaapy) carry its ref.
 */
export function existingComplaintRef(error: unknown): { code: 'complaint_exists' | 'complaint_escalated'; ref: string } | null {
  const { status, code, body } = parseApiError(error);
  if (status !== 409 || (code !== 'complaint_exists' && code !== 'complaint_escalated')) return null;
  const ref = (body as { complaintRef?: unknown } | null)?.complaintRef;
  return typeof ref === 'string' && ref ? { code, ref } : null;
}

// ---- Shop ------------------------------------------------------------------

/** received: customers complaining to the shop; mine: what the shop sent to Kaapy. */
export type ShopComplaintBox = 'received' | 'mine';

/**
 * Always to Kaapy. Errors: 404, 400 complaint_not_allowed (the shop's own
 * gave/got entries), 409 complaint_exists {complaintRef}, 429 complaint_limit.
 */
export function createShopComplaint(details: { recordRef: string; reason: ComplaintReason; message?: string }): Promise<Complaint> {
  return apiRequest<Complaint>('/shops/me/complaints', {
    data: { reason: details.reason, recordRef: details.recordRef, ...(details.message ? { message: details.message } : {}) },
    method: 'POST',
  });
}

/** Newest first. */
export function fetchShopComplaints(
  params: { box: ShopComplaintBox; status?: ComplaintStatus; cursor?: string | null; limit?: number },
): Promise<ComplaintPage> {
  return apiRequest<ComplaintPage>('/shops/me/complaints', {
    params: { box: params.box, cursor: params.cursor ?? undefined, limit: params.limit ?? 30, status: params.status },
  });
}

/** The badge: complaints customers sent to the shop that are still open. */
export function fetchShopComplaintCounts(): Promise<{ receivedOpen: number }> {
  return apiRequest<{ receivedOpen: number }>('/shops/me/complaints/counts');
}

export function fetchShopComplaint(ref: string): Promise<Complaint> {
  return apiRequest<Complaint>(`/shops/me/complaints/${encodeURIComponent(ref)}`);
}

/**
 * Answers a customer's complaint: a reply, a new status, or both (resolved and
 * rejected need a reply). Errors: 400 reply_required, 403 complaint_read_only
 * (the shop's own complaint to Kaapy), 409 complaint_closed.
 */
export function answerShopComplaint(
  ref: string,
  answer: { text?: string; status?: Exclude<ComplaintStatus, 'open'> },
): Promise<Complaint> {
  return apiRequest<Complaint>(`/shops/me/complaints/${encodeURIComponent(ref)}/replies`, {
    data: { ...(answer.text ? { text: answer.text } : {}), ...(answer.status ? { status: answer.status } : {}) },
    method: 'POST',
  });
}

// ---- Change events -----------------------------------------------------------

const listeners = new Set<() => void>();

/** Tells Home and Profile that the shop answered a complaint (the badge may change). */
export function onComplaintsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitComplaintsChanged(): void {
  listeners.forEach((listener) => listener());
}
