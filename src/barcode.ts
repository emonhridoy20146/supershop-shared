/**
 * Barcode utilities (CAT-03, CAT-05, CAT-06): GTIN check digits for manufacturer codes, in-house
 * EAN-13 generation, scan clean-up and lookup keys, pack barcodes, and scale labels (weight- or
 * price-embedded, configurable prefix). GS1 DataMatrix / Digital Link data is in `gs1.ts`.
 *
 * In-house codes use the GS1 prefix `04` ("restricted circulation within a company"), which no
 * manufacturer is assigned, so a generated code can never collide with a product's own EAN. It
 * also stays clear of the scale-label prefix `2` (docs/07-business-rules.md §2.4).
 */

import { divRoundHalfUp } from "./money";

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

// ---------------------------------------------------------------------------------------------
// Scanning: clean-up and lookup keys

/**
 * A scanned code as the scanner sent it, cleaned: surrounding spaces and line breaks removed, and
 * the AIM symbology identifier (`]E0`, `]C1`, `]d2` …) some scanners put in front dropped. The GS
 * separator (U+001D) inside GS1 data is kept.
 */
export function normalizeScannedCode(raw: string): string {
  return raw.replace(/^[\s\r\n]+|[\s\r\n]+$/g, "").replace(/^\][A-Za-z][0-9A-Za-z]/, "");
}

/**
 * The codes to look a scan up by, most exact first: a UPC-A is also stored as its EAN-13 form
 * (leading 0) and the other way round, and a GTIN-14 with a leading 0 as its EAN-13.
 */
export function barcodeLookupKeys(code: string): string[] {
  const keys = [code];
  if (/^\d{12}$/.test(code)) keys.push(`0${code}`);
  if (/^0\d{12}$/.test(code)) keys.push(code.slice(1));
  if (/^0\d{13}$/.test(code)) keys.push(code.slice(1));
  return keys;
}

// ---------------------------------------------------------------------------------------------
// Pack barcodes (CAT-05, docs/07 §2.3)

/** Quantity added by scanning a barcode `times` times: its pack quantity × times. */
export function packScanQtyMilli(packQtyMilli: number, times = 1): number {
  if (!Number.isSafeInteger(packQtyMilli) || packQtyMilli <= 0) {
    throw new RangeError("pack quantity must be a positive integer");
  }
  if (!Number.isSafeInteger(times) || times <= 0)
    throw new RangeError("times must be a positive integer");
  const qty = packQtyMilli * times;
  if (!Number.isSafeInteger(qty)) throw new RangeError("quantity out of range");
  return qty;
}

// ---------------------------------------------------------------------------------------------
// Scale barcodes (CAT-06, docs/07 §2.4)

/**
 * Layout of in-store scale labels: an EAN-13 whose first digit(s) are the configured prefix;
 * digits 2–6 (counting from 0) are the SKU's scale code, digits 7–11 the weight in grams (= milli
 * of a kg or litre item) or the price in paisa, digit 12 the check digit. With a one-digit prefix
 * the digit after it is free (scales often print a department or flag there).
 */
export type ScaleValueKind = "weight" | "price";

export interface ScaleBarcodeFormat {
  /** One or two digits, e.g. "2" or "21". */
  readonly prefix: string;
  readonly valueKind: ScaleValueKind;
}

export const DEFAULT_SCALE_BARCODE_FORMAT: ScaleBarcodeFormat = {
  prefix: "2",
  valueKind: "weight",
};
export const SCALE_CODE_DIGITS = 5;
export const SCALE_VALUE_DIGITS = 5;

export interface ScaleBarcode {
  readonly code: string;
  readonly format: ScaleBarcodeFormat;
  /** Five-digit scale code of the SKU (`variant_branch` / variant setting). */
  readonly scaleCode: string;
  readonly valueKind: ScaleValueKind;
  /** Weight-embedded labels: grams, i.e. milli-units of a kg (or ml of a litre) SKU. */
  readonly qtyMilli: number | null;
  /** Price-embedded labels: the label price in paisa. */
  readonly pricePaisa: number | null;
}

function assertFormat(format: ScaleBarcodeFormat): void {
  if (!/^\d{1,2}$/.test(format.prefix)) throw new RangeError("a scale prefix is one or two digits");
}

/** The format whose prefix a code starts with (the longest prefix wins), or null. */
export function scaleFormatOf(
  code: string,
  formats: readonly ScaleBarcodeFormat[] = [DEFAULT_SCALE_BARCODE_FORMAT],
): ScaleBarcodeFormat | null {
  let best: ScaleBarcodeFormat | null = null;
  for (const format of formats) {
    assertFormat(format);
    if (
      code.startsWith(format.prefix) &&
      (best === null || format.prefix.length > best.prefix.length)
    ) {
      best = format;
    }
  }
  return best;
}

/** Reads a scale label, or null when the code is not a valid label of one of the formats. */
export function parseScaleBarcode(
  code: string,
  formats: readonly ScaleBarcodeFormat[] = [DEFAULT_SCALE_BARCODE_FORMAT],
): ScaleBarcode | null {
  if (!/^\d{13}$/.test(code) || gtinKind(code) !== "ean13") return null;
  const format = scaleFormatOf(code, formats);
  if (format === null) return null;
  const scaleCode = code.slice(2, 2 + SCALE_CODE_DIGITS);
  const value = Number(code.slice(7, 7 + SCALE_VALUE_DIGITS));
  return {
    code,
    format,
    scaleCode,
    valueKind: format.valueKind,
    qtyMilli: format.valueKind === "weight" ? value : null,
    pricePaisa: format.valueKind === "price" ? value : null,
  };
}

/**
 * Quantity of a price-embedded label: label price ÷ unit price, in milli-units, rounded half-up
 * (docs/07 §2.4). The sale line then charges exactly the label price (`labelPricePaisa`).
 */
export function qtyFromLabelPrice(labelPricePaisa: number, unitPricePaisa: number): number {
  if (!Number.isSafeInteger(labelPricePaisa) || labelPricePaisa < 0) {
    throw new RangeError("label price must be a non-negative integer");
  }
  if (!Number.isSafeInteger(unitPricePaisa) || unitPricePaisa <= 0) {
    throw new RangeError("unit price must be a positive integer");
  }
  return Number(divRoundHalfUp(BigInt(labelPricePaisa) * 1000n, BigInt(unitPricePaisa)));
}

/** Builds a scale label code (for labels the shop prints itself, CAT-12). */
export function scaleBarcode(input: {
  readonly format?: ScaleBarcodeFormat;
  readonly scaleCode: string;
  /** Grams for a weight label, paisa for a price label. */
  readonly value: number;
  /** The free digit after a one-digit prefix (default 0). */
  readonly flagDigit?: string;
}): string {
  const format = input.format ?? DEFAULT_SCALE_BARCODE_FORMAT;
  assertFormat(format);
  if (!/^\d{5}$/.test(input.scaleCode)) throw new RangeError("a scale code is five digits");
  if (
    !Number.isSafeInteger(input.value) ||
    input.value < 0 ||
    input.value >= 10 ** SCALE_VALUE_DIGITS
  ) {
    throw new RangeError("the label value must fit in five digits");
  }
  const flag = input.flagDigit ?? "0";
  if (!/^\d$/.test(flag)) throw new RangeError("the flag is one digit");
  const head = format.prefix.length === 2 ? format.prefix : `${format.prefix}${flag}`;
  const body = `${head}${input.scaleCode}${String(input.value).padStart(SCALE_VALUE_DIGITS, "0")}`;
  return `${body}${gtinCheckDigit(body)}`;
}

/** Five-digit scale code from a number (PLU number on the scale). */
export function scaleCodeOf(plu: number): string {
  if (!Number.isSafeInteger(plu) || plu < 0 || plu >= 10 ** SCALE_CODE_DIGITS) {
    throw new RangeError("a scale code is 0 … 99999");
  }
  return String(plu).padStart(SCALE_CODE_DIGITS, "0");
}
