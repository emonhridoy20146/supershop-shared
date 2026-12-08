/**
 * ONL-26 (D-208): reads the lines of a customer's typed order ("2 kg rice", "Oil 1 ltr",
 * "৩টা সাবান") into a quantity in milli-units of the base unit and the words to search for.
 * Integer arithmetic only; a quantity that is not a whole number of milli-units is dropped.
 */
import { milliQty, type MilliQty } from "./money";

const MILLI_PER_UNIT = 1000;
const MAX_FRACTION_DIGITS = 3;
const MAX_LINES = 50;
const MIN_QUERY_LENGTH = 2;
const DOZEN = 12;

/** Milli-units of the base unit per one of the written unit. */
const UNIT_FACTORS: Readonly<Record<string, number>> = {
  kg: MILLI_PER_UNIT,
  kgs: MILLI_PER_UNIT,
  kilo: MILLI_PER_UNIT,
  কেজি: MILLI_PER_UNIT,
  g: 1,
  gm: 1,
  gms: 1,
  gram: 1,
  grams: 1,
  গ্রাম: 1,
  l: MILLI_PER_UNIT,
  ltr: MILLI_PER_UNIT,
  litre: MILLI_PER_UNIT,
  liter: MILLI_PER_UNIT,
  লিটার: MILLI_PER_UNIT,
  ml: 1,
  pc: MILLI_PER_UNIT,
  pcs: MILLI_PER_UNIT,
  piece: MILLI_PER_UNIT,
  pieces: MILLI_PER_UNIT,
  x: MILLI_PER_UNIT,
  টা: MILLI_PER_UNIT,
  টি: MILLI_PER_UNIT,
  পিস: MILLI_PER_UNIT,
  packet: MILLI_PER_UNIT,
  packets: MILLI_PER_UNIT,
  pkt: MILLI_PER_UNIT,
  প্যাকেট: MILLI_PER_UNIT,
  dozen: DOZEN * MILLI_PER_UNIT,
  ডজন: DOZEN * MILLI_PER_UNIT,
};

const BANGLA_ZERO = "০".charCodeAt(0);

// Bangla digits, e.g. "২.৫" → "2.5" (rejects nothing; other text is kept):
// https://regex101.com/?regex=%5B%E0%A7%A6-%E0%A7%AF%5D&testString=%E0%A7%A8.%E0%A7%AB
const BANGLA_DIGIT = /[০-৯]/gu;

// A number with the word after it (letters and Bangla vowel signs), e.g. "2 kg", "1.5ltr", "৩টা", "x3", "500 g", "2 rice";
// not a number inside a word such as "a4" (the caller also skips "7up": no space, no unit):
// https://regex101.com/?regex=(%3F%3C!%5B%5Cp%7BL%7D%5Cp%7BM%7D%5D)(%3F%3Ax%5Cs*)%3F(%5Cd%2B(%3F%3A%5B.%2C%5D%5Cd%2B)%3F)(%5Cs*)(%5B%5Cp%7BL%7D%5Cp%7BM%7D%5D%2B)%3F&flags=gu
const QUANTITY = /(?<![\p{L}\p{M}])(?:x\s*)?(\d+(?:[.,]\d+)?)(\s*)([\p{L}\p{M}]+)?/gu;

// Line breaks, commas, semicolons and plus signs split an order into lines: "rice 2kg, oil 1l":
// https://regex101.com/?regex=%5B%5Cn%2C%3B%2B%5D%2B&testString=rice%202kg%2C%20oil%201l
const LINE_SEPARATORS = /[\n,;+]+/u;

// Spaces and dashes collapse to one space: "rice  -  miniket" → "rice miniket":
// https://regex101.com/?regex=%5B%5Cs%5C-%E2%80%93%5D%2B&testString=rice%20%20-%20%20miniket
const SPACES = /[\s\-–]+/gu;

function westernDigits(text: string): string {
  return text.replace(BANGLA_DIGIT, (digit) =>
    String.fromCharCode(digit.charCodeAt(0) - BANGLA_ZERO + "0".charCodeAt(0)),
  );
}

/** "1.5" × 1000 → 1500 without floating point; null when not a whole number of milli-units. */
function scaled(amount: string, factor: number): number | null {
  // The decimal mark, "1.5" or "1,5" (no other character splits the number):
  // https://regex101.com/?regex=%5B.%2C%5D&testString=1.5
  const [whole = "0", fraction = ""] = amount.split(/[.,]/u);
  if (fraction.length > MAX_FRACTION_DIGITS) return null;
  const thousandths =
    Number(whole) * MILLI_PER_UNIT + Number(fraction.padEnd(MAX_FRACTION_DIGITS, "0"));
  const product = thousandths * factor;
  if (product % MILLI_PER_UNIT !== 0) return null;
  const milli = product / MILLI_PER_UNIT;
  return Number.isSafeInteger(milli) && milli > 0 ? milli : null;
}

export interface OrderTextLine {
  /** The line as the customer wrote it (trimmed). */
  readonly text: string;
  readonly qtyMilli: MilliQty | null;
  /** The words left to search the catalogue with (lower case). */
  readonly query: string;
}

interface QuantityFound {
  readonly qtyMilli: number;
  readonly start: number;
  readonly end: number;
}

/** The first number that reads as a quantity: a known unit after it, or no word glued to it. */
function quantityIn(normalised: string): QuantityFound | null {
  const found = [...normalised.matchAll(QUANTITY)]
    .map((match) => {
      const [all, amount = "", space = "", word] = match;
      const factor = word === undefined ? undefined : UNIT_FACTORS[word];
      if (factor === undefined && word !== undefined && space === "") return null;
      const qtyMilli = scaled(amount, factor ?? MILLI_PER_UNIT);
      if (qtyMilli === null) return null;
      const length = factor === undefined ? all.length - (word?.length ?? 0) : all.length;
      return { qtyMilli, start: match.index, end: match.index + length };
    })
    .find((candidate) => candidate !== null);
  return found ?? null;
}

/** One line of a typed order. */
export function parseOrderLine(line: string): OrderTextLine {
  const text = line.trim();
  const normalised = westernDigits(text).toLowerCase();
  const found = quantityIn(normalised);
  const rest = found
    ? normalised.slice(0, found.start) + " " + normalised.slice(found.end)
    : normalised;
  return {
    text,
    qtyMilli: found ? milliQty(found.qtyMilli) : null,
    query: rest.replace(SPACES, " ").trim(),
  };
}

/** The lines of a typed order worth searching for (blank and one-letter lines are left out). */
export function parseOrderText(message: string): OrderTextLine[] {
  return message
    .split(LINE_SEPARATORS)
    .map(parseOrderLine)
    .filter((line) => line.query.length >= MIN_QUERY_LENGTH)
    .slice(0, MAX_LINES);
}
