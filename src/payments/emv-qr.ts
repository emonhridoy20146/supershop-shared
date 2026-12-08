/**
 * INT-02 / POS-25 (task 7.8): Bangla QR is the EMVCo merchant-presented QR. A dynamic code carries
 * the bill's amount and reference, so the payer cannot type a wrong amount. The merchant account
 * template (tag, globally unique identifier, merchant id) comes from the acquirer; nothing here is
 * acquirer-specific. Pure functions: the API builds the string, the POS and customer display draw
 * it, and the desktop POS can build it offline.
 */
import type { Paisa } from "../money";

/** The payload is ASCII only (`clean` strips the rest), so a byte is a char code. */
function asciiBytes(text: string): number[] {
  return Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    if (code > 0x7e) throw new RangeError("EMV QR text must be ASCII");
    return code;
  });
}

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF), as EMVCo requires, upper-case hex. */
export function crc16Ccitt(text: string): string {
  let crc = 0xffff;
  for (const byte of asciiBytes(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function field(id: string, value: string): string {
  const length = asciiBytes(value).length;
  if (length === 0 || length > 99) throw new RangeError(`EMV QR field ${id} must be 1–99 bytes`);
  return `${id}${String(length).padStart(2, "0")}${value}`;
}

/** Letters, digits and common punctuation only (scanners differ on the rest). */
function clean(value: string, max: number): string {
  return value
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .slice(0, max);
}

/** Paisa as the EMV amount: "150" for ৳150, "150.5" never — always two decimals when not whole. */
export function emvAmount(amount: Paisa): string {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new RangeError("amount must be > 0");
  const taka = Math.floor(amount / 100);
  const rest = amount % 100;
  return rest === 0 ? String(taka) : `${taka}.${String(rest).padStart(2, "0")}`;
}

export interface EmvQrInput {
  /** The acquirer's merchant account template: tag 26–51, its GUID and the merchant id. */
  readonly account: {
    readonly tag: string;
    readonly guid: string;
    readonly merchantId: string;
    /** PAY-11 (D-203): the acquirer's sub-merchant (outlet) id, sub-field 02. */
    readonly subMerchantId?: string | null;
  };
  /** ISO 18245 merchant category code (5411 = grocery stores, supermarkets). */
  readonly mcc: string;
  readonly merchantName: string;
  readonly city: string;
  /** Null makes a static code (the payer types the amount). */
  readonly amountPaisa: Paisa | null;
  /** Shown to the payer and returned in the confirmation: the bill or intent reference. */
  readonly billNumber?: string | null;
  readonly referenceLabel?: string | null;
  readonly terminalLabel?: string | null;
  /** Additional data 62-03: the outlet (store label). */
  readonly storeLabel?: string | null;
}

/** The QR payload string (draw it as a QR code, error correction M). */
export function buildEmvQr(input: EmvQrInput): string {
  if (!/^(2[6-9]|[34]\d|5[01])$/.test(input.account.tag)) {
    throw new RangeError("the merchant account tag is 26–51");
  }
  if (!/^\d{4}$/.test(input.mcc)) throw new RangeError("the MCC has 4 digits");
  const additional = [
    input.billNumber ? field("01", clean(input.billNumber, 25)) : "",
    input.storeLabel ? field("03", clean(input.storeLabel, 25)) : "",
    input.referenceLabel ? field("05", clean(input.referenceLabel, 25)) : "",
    input.terminalLabel ? field("07", clean(input.terminalLabel, 25)) : "",
  ].join("");
  const body = [
    field("00", "01"),
    field("01", input.amountPaisa === null ? "11" : "12"),
    field(
      input.account.tag,
      field("00", clean(input.account.guid, 32)) +
        field("01", clean(input.account.merchantId, 40)) +
        (input.account.subMerchantId ? field("02", clean(input.account.subMerchantId, 25)) : ""),
    ),
    field("52", input.mcc),
    field("53", "050"),
    input.amountPaisa === null ? "" : field("54", emvAmount(input.amountPaisa)),
    field("58", "BD"),
    field("59", clean(input.merchantName, 25) || "MERCHANT"),
    field("60", clean(input.city, 15) || "DHAKA"),
    additional ? field("62", additional) : "",
  ].join("");
  const withCrcTag = `${body}6304`;
  return `${withCrcTag}${crc16Ccitt(withCrcTag)}`;
}

/** Reads the top-level fields back (tests, and checking a code a terminal shows). */
export function parseEmvQr(payload: string): Map<string, string> {
  const fields = new Map<string, string>();
  let at = 0;
  while (at < payload.length) {
    const id = payload.slice(at, at + 2);
    const length = Number(payload.slice(at + 2, at + 4));
    if (!/^\d{2}$/.test(id) || !Number.isInteger(length)) throw new RangeError("not an EMV QR");
    fields.set(id, payload.slice(at + 4, at + 4 + length));
    at += 4 + length;
  }
  const crc = fields.get("63");
  if (!crc || crc16Ccitt(payload.slice(0, -4)) !== crc) throw new RangeError("bad EMV QR checksum");
  return fields;
}

export const BANGLA_QR_DEFAULT_MCC = "5411";
