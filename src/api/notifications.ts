/**
 * How the customer was told about an entry. The server tells the customer
 * itself when the entry is saved (in the Kaapy app if they use it, else by
 * email); the app only shows the status.
 * - pending: on its way
 * - app_sent: in the customer's Kaapy app (and pushed to their phone)
 * - email_sent / not_delivered: the email's outcome
 * - sms_sent: only on entries saved while the app still sent SMS
 * - skipped: messages are off, or the customer has no email
 * - unknown: no outcome was recorded
 */
export type NotificationStatus =
  | 'pending'
  | 'app_sent'
  | 'sms_sent'
  | 'email_sent'
  | 'not_delivered'
  | 'unknown'
  | 'skipped';
