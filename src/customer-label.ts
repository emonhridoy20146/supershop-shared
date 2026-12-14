import { maskPhone } from "./phone";

/** What stands for a customer who gave only a number (D-276): `0171****678`. */
export const WALK_IN_LABEL = "Walk-in customer";

/**
 * The one way a customer is named on screens, receipts, invoices, statements, SMS and reports
 * (D-276): their name, or their masked number when they gave only a number. `phone` may be
 * the full number or its stored masked form.
 */
export function customerLabel(name: string | null, phone: string | null): string {
  const given = name?.trim();
  if (given) return given;
  if (phone) return phone.includes("*") ? phone : maskPhone(phone);
  return WALK_IN_LABEL;
}

/**
 * The name a customer gave, from a stored name that may be the stand-in label (D-276): `null`
 * when the stored name is just their masked number. For copies that keep no `nameGiven` flag,
 * such as the desktop till's.
 */
export function givenNameOf(name: string, phone: string | null): string | null {
  if (phone === null) return name;
  const masked = phone.includes("*") ? phone : maskPhone(phone);
  return name === masked ? null : name;
}
