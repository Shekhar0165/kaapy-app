/**
 * Random RFC 4122 version-4 UUID, used as an idempotency key for saving an entry.
 * Hermes has no crypto.randomUUID; uniqueness (not secrecy) is all that's needed
 * here, and the backend only compares keys within one shop.
 */
export function uuidV4(): string {
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6] % 16) + 0x40; // version 4
  bytes[8] = (bytes[8] % 64) + 0x80; // RFC 4122 variant
  const hex = bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
