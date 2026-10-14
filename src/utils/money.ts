// All money formatting lives here. The API sends integer paise; screens show rupees.

/** Indian digit grouping for a non-negative integer string: 120000 -> "1,20,000". */
function groupIndian(digits: string): string {
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${lastThree}` : lastThree;
}

/** ₹ amount from whole rupees, Indian grouping, sign dropped: 120000 -> "₹1,20,000". */
export function formatRupees(rupees: number): string {
  return `₹${groupIndian(Math.round(Math.abs(rupees)).toString())}`;
}

/**
 * ₹ amount from integer paise, sign dropped. Whole rupees show no decimals
 * (12000000 -> "₹1,20,000"); otherwise two (12050 -> "₹120.50").
 */
export function formatPaise(paise: number): string {
  const absolute = Math.abs(Math.round(paise));
  const rupees = Math.floor(absolute / 100);
  const remainder = absolute % 100;
  const whole = `₹${groupIndian(rupees.toString())}`;
  return remainder === 0 ? whole : `${whole}.${remainder.toString().padStart(2, '0')}`;
}

/** 1,00,00,000 rupees, the most one entry can be (same limit as the backend). */
export const MAX_ENTRY_PAISE = 1_000_000_000;

const RUPEE_INPUT = /^(\d{1,9})(?:\.(\d{0,2}))?$/;

/**
 * Integer paise from what the owner typed in rupees ("500", "500.5", "1,200.75").
 * Pure string arithmetic, never floating point: "0.29" -> 29, not 28.999….
 * Returns null for anything that isn't a positive amount up to ₹1,00,00,000.
 */
export function parseRupeesToPaise(input: string): number | null {
  const match = RUPEE_INPUT.exec(input.trim().replace(/,/g, ''));
  if (!match) return null;
  const rupees = match[1];
  const fraction = (match[2] ?? '').padEnd(2, '0');
  const paise = Number(rupees) * 100 + Number(fraction);
  return paise > 0 && paise <= MAX_ENTRY_PAISE ? paise : null;
}

/** Keeps what the user types to digits and one decimal point with up to 2 decimals. */
export function sanitizeRupeeInput(text: string): string {
  const cleaned = text.replace(/[^\d.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  const wholeDigits = whole.replace(/^0+(?=\d)/, '').slice(0, 9);
  return rest.length === 0 ? wholeDigits : `${wholeDigits || '0'}.${rest.join('').slice(0, 2)}`;
}

/** Whole or fractional rupees from paise, for arithmetic on screen. */
export function paiseToRupees(paise: number): number {
  return paise / 100;
}
