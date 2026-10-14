// Same rules as the backend (kaapy/src/customer/phone.ts).
const MOBILE_PATTERN = /^[6-9]\d{9}$/;

/**
 * The 10-digit national number of an Indian mobile, from any common format:
 * "+91 98765-43210", "09876543210", "919876543210". Null when not a valid mobile.
 */
export function toIndianMobile(input: string): string | null {
  const compact = input.trim().replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;

  const digits = compact.replace(/^\+/, '');
  let national = digits;
  if (compact.startsWith('+')) {
    if (!digits.startsWith('91')) return null;
    national = digits.slice(2);
  } else if (digits.length === 14 && digits.startsWith('0091')) {
    national = digits.slice(4);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    national = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    national = digits.slice(1);
  }

  return MOBILE_PATTERN.test(national) ? national : null;
}

export function isValidIndianMobile(tenDigits: string): boolean {
  return MOBILE_PATTERN.test(tenDigits);
}
