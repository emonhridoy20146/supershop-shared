/**
 * GS1 data on 2D codes (CAT-24): element strings from GS1 DataMatrix / QR / GS1-128 scans and
 * GS1 Digital Link URLs, giving the GTIN, batch, expiry, serial, net weight and price used at the
 * POS and at receiving. Only the application identifiers (AIs) a grocery retailer meets are
 * decoded; others are kept as raw text when their length can be told, else the scan is refused.
 */
import { isBusinessDate } from "./dates";
import { divRoundHalfUp } from "./money";

/** The GS separator (FNC1) that ends a variable-length field. */
export const GS1_SEPARATOR = "\u001d";

export interface Gs1Data {
  readonly gtin: string | null;
  readonly batch: string | null;
  /** `YYYY-MM-DD` (AI 17). */
  readonly expiryDate: string | null;
  /** `YYYY-MM-DD` (AI 15 best before, 16 sell by). */
  readonly bestBeforeDate: string | null;
  readonly productionDate: string | null;
  readonly serial: string | null;
  /** AI 310n: net weight in milli-units of a kg (grams). */
  readonly netWeightMilli: number | null;
  /** AI 392n: amount payable in paisa. */
  readonly pricePaisa: number | null;
  /** AI 30 / 37: count of items. */
  readonly count: number | null;
  /** Every AI found, as text. */
  readonly fields: Readonly<Record<string, string>>;
}

/** Total length (AI + data) of the AIs whose data length is fixed by the GS1 standard. */
const FIXED_TOTAL_LENGTH: Readonly<Record<string, number>> = {
  "00": 20,
  "01": 16,
  "02": 16,
  "03": 16,
  "04": 18,
  "11": 8,
  "12": 8,
  "13": 8,
  "14": 8,
  "15": 8,
  "16": 8,
  "17": 8,
  "18": 8,
  "19": 8,
  "20": 4,
  "31": 10,
  "32": 10,
  "33": 10,
  "34": 10,
  "35": 10,
  "36": 10,
  "41": 16,
};

const FOUR_DIGIT_AI = new Set([
  "31",
  "32",
  "33",
  "34",
  "35",
  "36",
  "39",
  "43",
  "70",
  "71",
  "72",
  "80",
  "81",
  "82",
]);
const THREE_DIGIT_AI = new Set(["23", "24", "25", "40", "41", "42"]);
const KNOWN_TWO_DIGIT = new Set([
  "00",
  "01",
  "02",
  "03",
  "04",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "20",
  "21",
  "22",
  "30",
  "37",
  "90",
  "91",
  "92",
  "93",
  "94",
  "95",
  "96",
  "97",
  "98",
  "99",
]);

function aiLength(start: string): number | null {
  const head = start.slice(0, 2);
  if (FOUR_DIGIT_AI.has(head)) return 4;
  if (THREE_DIGIT_AI.has(head)) return 3;
  if (KNOWN_TWO_DIGIT.has(head)) return 2;
  return null;
}

/** `YYMMDD` → `YYYY-MM-DD` in 2000–2099; day `00` means the last day of the month. */
export function gs1Date(value: string): string | null {
  if (!/^\d{6}$/.test(value)) return null;
  const year = 2000 + Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  let day = Number(value.slice(4, 6));
  if (month < 1 || month > 12) return null;
  if (day === 0) day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return isBusinessDate(date) ? date : null;
}

/** A decimal field such as AI 3103 (`n` = 3 decimals) scaled to `targetDecimals`, half-up. */
function scaled(digits: string, decimals: number, targetDecimals: number): number | null {
  if (!/^\d+$/.test(digits)) return null;
  const value = BigInt(digits);
  const shift = targetDecimals - decimals;
  return Number(
    shift >= 0 ? value * 10n ** BigInt(shift) : divRoundHalfUp(value, 10n ** BigInt(-shift)),
  );
}

function toData(fields: Record<string, string>): Gs1Data {
  let netWeightMilli: number | null = null;
  let pricePaisa: number | null = null;
  for (const [ai, value] of Object.entries(fields)) {
    if (/^310\d$/.test(ai)) netWeightMilli = scaled(value, Number(ai[3]), 3);
    if (/^392\d$/.test(ai)) pricePaisa = scaled(value, Number(ai[3]), 2);
  }
  const count = fields["30"] ?? fields["37"];
  return {
    gtin: fields["01"] ?? fields["02"] ?? null,
    batch: fields["10"] ?? null,
    expiryDate: fields["17"] === undefined ? null : gs1Date(fields["17"]),
    bestBeforeDate:
      fields["15"] !== undefined
        ? gs1Date(fields["15"])
        : fields["16"] !== undefined
          ? gs1Date(fields["16"])
          : null,
    productionDate: fields["11"] === undefined ? null : gs1Date(fields["11"]),
    serial: fields["21"] ?? null,
    netWeightMilli,
    pricePaisa,
    count: count !== undefined && /^\d{1,8}$/.test(count) ? Number(count) : null,
    fields,
  };
}

/**
 * Parses a GS1 element string as a scanner sends it (`]d2` / `]Q3` / `]C1` prefix optional,
 * variable fields ended by GS) or in human-readable form (`(01)09501101530003(17)270131(10)AB12`).
 * Returns null when the text is not GS1 data or an AI cannot be read.
 */
export function parseGs1ElementString(raw: string): Gs1Data | null {
  const trimmed = raw.trim();
  let text = trimmed.replace(/^\](d2|Q3|C1|e0)/, "");
  const marked = text !== trimmed || text.includes(GS1_SEPARATOR);
  if (text.startsWith(GS1_SEPARATOR)) text = text.slice(1);
  if (text.startsWith("(")) {
    const fields: Record<string, string> = {};
    const pattern = /\((\d{2,4})\)([^(]*)/g;
    let consumed = 0;
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
      const [whole, ai = "", value = ""] = match;
      if (match.index !== consumed || value === "") return null;
      fields[ai] = value.trim();
      consumed += whole.length;
    }
    return consumed === text.length && Object.keys(fields).length > 0 ? toData(fields) : null;
  }
  // Without a GS1 symbology identifier or separator, only an SSCC or GTIN start is GS1 data, so
  // an ordinary EAN-13 is never read as an element string.
  if (!/^\d{2}/.test(text) || (!marked && !/^0[0-2]/.test(text))) return null;
  const fields: Record<string, string> = {};
  let at = 0;
  while (at < text.length) {
    const length = aiLength(text.slice(at, at + 2));
    if (length === null) return null;
    const ai = text.slice(at, at + length);
    if (!/^\d+$/.test(ai) || ai.length !== length) return null;
    const fixed = FIXED_TOTAL_LENGTH[ai.slice(0, 2)];
    let value: string;
    if (fixed !== undefined) {
      value = text.slice(at + length, at + fixed);
      if (value.length !== fixed - length) return null;
      at += fixed;
      if (text[at] === GS1_SEPARATOR) at += 1;
    } else {
      const end = text.indexOf(GS1_SEPARATOR, at + length);
      value = text.slice(at + length, end === -1 ? text.length : end);
      at = end === -1 ? text.length : end + 1;
    }
    if (value === "" || value.includes(GS1_SEPARATOR)) return null;
    fields[ai] = value;
  }
  return toData(fields);
}

/**
 * Parses a GS1 Digital Link URL (`https://example.com/01/09501101530003/10/AB12?17=270131`).
 * The host is not checked: any domain may carry a Digital Link. Returns null for other URLs.
 */
export function parseGs1DigitalLink(url: string): Gs1Data | null {
  const match = /^https?:\/\/[^/?#]+(\/[^?#]*)?(\?[^#]*)?/i.exec(url.trim());
  if (!match) return null;
  const segments = (match[1] ?? "").split("/").filter((part) => part !== "");
  const start = segments.findIndex(
    (part, index) => (part === "01" || part === "02") && index + 1 < segments.length,
  );
  if (start === -1) return null;
  const fields: Record<string, string> = {};
  for (let index = start; index + 1 < segments.length; index += 2) {
    const ai = segments[index] ?? "";
    if (!/^\d{2,4}$/.test(ai)) return null;
    fields[ai] = decodeURIComponent(segments[index + 1] ?? "");
  }
  for (const pair of (match[2] ?? "").replace(/^\?/, "").split("&")) {
    const [key = "", value = ""] = pair.split("=");
    if (/^\d{2,4}$/.test(key) && value !== "") fields[key] = decodeURIComponent(value);
  }
  const gtin = fields["01"] ?? fields["02"] ?? "";
  if (!/^\d{8}$|^\d{12,14}$/.test(gtin)) return null;
  fields[fields["01"] !== undefined ? "01" : "02"] = gtin.padStart(14, "0");
  return toData(fields);
}

/** Either form of GS1 data, or null. */
export function parseGs1(raw: string): Gs1Data | null {
  const text = raw.trim();
  return /^https?:\/\//i.test(text) ? parseGs1DigitalLink(text) : parseGs1ElementString(text);
}
