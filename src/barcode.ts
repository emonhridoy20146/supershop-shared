/**
 * Barcode utilities (CAT-03). GTIN check digits for manufacturer codes and in-house EAN-13
 * generation. Scale barcodes (CAT-06) are added to this file in task 3.2.
 *
 * In-house codes use the GS1 prefix `04` ("restricted circulation within a company"), which no
 * manufacturer is assigned, so a generated code can never collide with a product's own EAN. It
 * also stays clear of the scale-label prefix `2` (docs/07-business-rules.md §2.4).
 */

export const INHOUSE_BARCODE_PREFIX = "04";
/** Digits of the running number inside an in-house EAN-13 (prefix + number + check = 13). */
export const INHOUSE_SEQUENCE_DIGITS = 10;

export type GtinKind = "ean13" | "ean8" | "upca";

/** GS1 mod-10 check digit of the digits before it (weights 3,1,3,… from the right). */
export function gtinCheckDigit(body: string): number {
  if (!/^\d+$/.test(body)) throw new RangeError(`not a digit string: "${body}"`);
  let sum = 0;
  for (let index = 0; index < body.length; index += 1) {
    const digit = Number(body[body.length - 1 - index]);
    sum += index % 2 === 0 ? digit * 3 : digit;
  }
  return (10 - (sum % 10)) % 10;
}

function hasValidCheckDigit(code: string): boolean {
  return gtinCheckDigit(code.slice(0, -1)) === Number(code.slice(-1));
}

/** The GTIN family of a numeric code with a valid check digit, or null. */
export function gtinKind(code: string): GtinKind | null {
  if (!/^\d+$/.test(code)) return null;
  const kinds: Record<number, GtinKind> = { 8: "ean8", 12: "upca", 13: "ean13" };
  const kind = kinds[code.length];
  return kind && hasValidCheckDigit(code) ? kind : null;
}

/** A purely numeric code of GTIN length (8, 12, 13) must carry a valid check digit. */
export function looksLikeGtin(code: string): boolean {
  return /^\d+$/.test(code) && [8, 12, 13].includes(code.length);
}

/** The in-house EAN-13 for a running number (1 … 9,999,999,999). */
export function inHouseEan13(sequence: number): string {
  if (
    !Number.isSafeInteger(sequence) ||
    sequence < 1 ||
    sequence >= 10 ** INHOUSE_SEQUENCE_DIGITS
  ) {
    throw new RangeError(`in-house barcode number out of range: ${sequence}`);
  }
  const body = `${INHOUSE_BARCODE_PREFIX}${String(sequence).padStart(INHOUSE_SEQUENCE_DIGITS, "0")}`;
  return `${body}${gtinCheckDigit(body)}`;
}

export function isInHouseBarcode(code: string): boolean {
  return (
    code.length === 13 && code.startsWith(INHOUSE_BARCODE_PREFIX) && gtinKind(code) === "ean13"
  );
}
