/**
 * Bangladeshi phone numbers. Stored in national form without separators:
 * mobile `01712345678` (11 digits, operator prefix 013–019), landline or IP `029123456` …
 * Displayed as `01712-345678` (docs/05-design-system.md §8). Masked in logs as `0171****678`
 * (docs/06-security.md §9).
 */

const MOBILE = /^01[3-9]\d{8}$/;
/** Landline (area code 02–08 …) and IP telephony (09…): 9 to 11 digits in national form. */
const LANDLINE = /^0[2-9]\d{7,9}$/;

/**
 * National form of a Bangladeshi number, or `null` when the input is not one.
 * Accepts `+880 1712-345678`, `8801712345678`, `01712 345678`, `(02) 9123456` and similar.
 */
export function normalizeBdPhone(input: string): string | null {
  const compact = input.trim().replace(/[\s\-.()]/g, "");
  if (!/^\+?\d+$/.test(compact)) return null;
  let digits = compact.startsWith("+") ? compact.slice(1) : compact;
  if (digits.startsWith("880")) digits = `0${digits.slice(3)}`;
  if (digits.startsWith("00")) return null;
  return MOBILE.test(digits) || LANDLINE.test(digits) ? digits : null;
}

/** True for a normalised mobile number (the only kind that can receive SMS OTP). */
export function isBdMobile(phone: string): boolean {
  return MOBILE.test(phone);
}

/** Display form: `01712-345678` for mobiles, `02-9123456` for Dhaka landlines. */
export function formatBdPhone(phone: string): string {
  if (MOBILE.test(phone)) return `${phone.slice(0, 5)}-${phone.slice(5)}`;
  if (phone.startsWith("02") && LANDLINE.test(phone)) return `02-${phone.slice(2)}`;
  return phone;
}

/** `0171****678` — safe for logs, receipts and other people's screens. */
export function maskPhone(phone: string): string {
  if (phone.length <= 7) return "*".repeat(phone.length);
  return `${phone.slice(0, 4)}${"*".repeat(phone.length - 7)}${phone.slice(-3)}`;
}
