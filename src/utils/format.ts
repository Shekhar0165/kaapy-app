import { formatRupees } from './money';

/** ₹ from whole rupees with Indian grouping (₹1,48,500). Sign is dropped. See utils/money. */
export const formatINR = formatRupees;

/** "+91 98765 43210" from "+919876543210" or a bare 10-digit number. */
export function formatPhone(phone: string): string {
  const digits = phone.replace(/^\+91/, '');
  return digits.length === 10 ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : phone;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
