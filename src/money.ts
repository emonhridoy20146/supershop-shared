/**
 * Money and quantity primitives. See docs/07-business-rules.md §1–§2.
 *
 * - Money is always an integer number of paisa (1 BDT = 100 paisa). Never a float.
 * - Quantity is always an integer number of milli-units (1 pc / 1 kg / 1 L = 1000).
 * - The only place a fractional result can appear is price × quantity, and it is
 *   rounded half-up to a whole paisa right there.
 */

declare const paisaBrand: unique symbol;
declare const milliBrand: unique symbol;

/** Integer paisa. 1 BDT = 100 paisa. */
export type Paisa = number & { readonly [paisaBrand]: true };
/** Integer thousandths of a unit. 1.250 kg = 1250. */
export type MilliQty = number & { readonly [milliBrand]: true };

export const CURRENCY_CODE = "BDT";
export const CURRENCY_SYMBOL = "৳";
export const MILLI = 1000;

function assertSafeInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer, got ${value}`);
  }
}

export function paisa(value: number): Paisa {
  assertSafeInt(value, "paisa");
  return value as Paisa;
}

export function milliQty(value: number): MilliQty {
  assertSafeInt(value, "milliQty");
  return value as MilliQty;
}

/** Integer division rounding half away from zero, done in BigInt to avoid float error. */
export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new RangeError("division by zero");
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const q = (2n * n + d) / (2n * d);
  return negative ? -q : q;
}

/** Digits, optionally grouped the Western (1,234,567) or the Bangladeshi (12,34,567) way. */
const TAKA_WHOLE = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})$/;

/**
 * Parse user input such as "1250", "1,250.5", "1,25,000" or "৳ 12.50" into paisa. More than two
 * decimals is an error, and so is a comma or space that is not a grouping separator: "1,25" is
 * not silently read as 125 taka.
 */
export function parseTaka(input: string): Paisa {
  const match = /^(-?)\s*৳?\s*([\d,]+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) throw new RangeError(`invalid amount: "${input}"`);
  const [, sign, whole = "0", fraction = ""] = match;
  if (!TAKA_WHOLE.test(whole)) throw new RangeError(`invalid amount: "${input}"`);
  const value = Number(whole.replaceAll(",", "")) * 100 + Number(fraction.padEnd(2, "0"));
  return paisa(sign === "-" && value !== 0 ? -value : value);
}

/** Parse a quantity such as "2" or "1.250" into milli-units. Rejects more than 3 decimals. */
export function parseQty(input: string): MilliQty {
  const match = /^(-?)(\d+)(?:\.(\d{1,3}))?$/.exec(input.trim());
  if (!match) throw new RangeError(`invalid quantity: "${input}"`);
  const [, sign, whole = "0", fraction = ""] = match;
  const value = Number(whole) * MILLI + Number(fraction.padEnd(3, "0"));
  return milliQty(sign === "-" ? -value : value);
}

export function addPaisa(...amounts: Paisa[]): Paisa {
  // Summed in BigInt so a partial sum beyond the safe range cannot lose paisa unnoticed.
  return paisa(Number(amounts.reduce((sum, a) => sum + BigInt(a), 0n)));
}

/** `amount − deduction`, e.g. a balance after a payment. May be negative. */
export function subtractPaisa(amount: Paisa, deduction: Paisa): Paisa {
  return paisa(Number(BigInt(amount) - BigInt(deduction)));
}

/** unit price × quantity, rounded half-up to a whole paisa. */
export function lineAmount(unitPrice: Paisa, qty: MilliQty): Paisa {
  return paisa(Number(divRoundHalfUp(BigInt(unitPrice) * BigInt(qty), BigInt(MILLI))));
}

/** amount × basis points (1% = 100 bp), rounded half-up. Used for percentage discounts. */
export function percentOf(amount: Paisa, basisPoints: number): Paisa {
  assertSafeInt(basisPoints, "basisPoints");
  return paisa(Number(divRoundHalfUp(BigInt(amount) * BigInt(basisPoints), 10_000n)));
}

/**
 * VAT contained in a VAT-inclusive amount (Bangladesh retail prices/MRP include VAT).
 * vat = gross × rate / (100% + rate)
 */
export function vatFromInclusive(gross: Paisa, rateBasisPoints: number): Paisa {
  assertSafeInt(rateBasisPoints, "rateBasisPoints");
  if (rateBasisPoints < 0) throw new RangeError("VAT rate cannot be negative");
  return paisa(
    Number(
      divRoundHalfUp(BigInt(gross) * BigInt(rateBasisPoints), 10_000n + BigInt(rateBasisPoints)),
    ),
  );
}

/** Round a payable amount to the nearest `stepPaisa` (default: whole taka) for cash settlement. */
export function roundCash(amount: Paisa, stepPaisa = 100): { rounded: Paisa; adjustment: Paisa } {
  assertSafeInt(stepPaisa, "stepPaisa");
  if (stepPaisa <= 0) throw new RangeError("stepPaisa must be positive");
  const rounded = paisa(Number(divRoundHalfUp(BigInt(amount), BigInt(stepPaisa))) * stepPaisa);
  return { rounded, adjustment: paisa(rounded - amount) };
}

/**
 * The smallest multiple of `stepPaisa` that is at least `amount`, e.g. the next ৳100 note above
 * a bill (the POS's quick cash buttons). Amounts at or below zero give zero.
 */
export function ceilToStep(amount: Paisa, stepPaisa: number): Paisa {
  assertSafeInt(stepPaisa, "stepPaisa");
  if (stepPaisa <= 0) throw new RangeError("stepPaisa must be positive");
  if (amount <= 0) return paisa(0);
  const step = BigInt(stepPaisa);
  return paisa(Number(((BigInt(amount) + step - 1n) / step) * step));
}

/** Split an amount across weights so that the parts sum exactly to the amount (largest remainder). */
export function allocate(amount: Paisa, weights: readonly number[]): Paisa[] {
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (
    weights.length === 0 ||
    total <= 0 ||
    weights.some((w) => w < 0 || !Number.isSafeInteger(w))
  ) {
    throw new RangeError("weights must be non-negative integers with a positive sum");
  }
  const sign = amount < 0 ? -1 : 1;
  const abs = BigInt(Math.abs(amount));
  const parts = weights.map((w) => (abs * BigInt(w)) / BigInt(total));
  let remainder = Number(abs - parts.reduce((sum, p) => sum + p, 0n));
  const order = weights
    .map((w, index) => ({ index, fraction: (abs * BigInt(w)) % BigInt(total) }))
    .sort((a, b) =>
      a.fraction === b.fraction ? a.index - b.index : a.fraction > b.fraction ? -1 : 1,
    );
  for (const { index } of order) {
    if (remainder <= 0) break;
    parts[index] = (parts[index] ?? 0n) + 1n;
    remainder -= 1;
  }
  return parts.map((p) => paisa(p === 0n ? 0 : sign * Number(p)));
}

/** Bangladeshi (lakh/crore) grouping: last three digits, then groups of two. Done by hand so
 * the output is identical in Node, browsers, Electron and React Native. */
function groupLakh(whole: number): string {
  const digits = String(whole);
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${head},${digits.slice(-3)}`;
}

/** "৳1,25,000.50" — Bangladeshi digit grouping, Latin digits, always 2 decimals. */
export function formatBDT(amount: Paisa, options: { symbol?: boolean } = {}): string {
  const { symbol = true } = options;
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const whole = Math.trunc(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  return `${sign}${symbol ? CURRENCY_SYMBOL : ""}${groupLakh(whole)}.${fraction}`;
}

/**
 * "125000.50": taka with two decimals, no symbol and no grouping, for data files (CSV/XLSX
 * exports that `parseTaka()` reads back). Screens use `formatBDT()`.
 */
export function formatTakaPlain(amount: Paisa): string {
  assertSafeInt(amount, "paisa");
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * How far a price is below the MRP, in basis points, rounded down so a label never promises more
 * than the real saving ("12% off" for 12.9 %). 0 when there is no MRP or the price is not lower.
 */
export function savingBelowMrpBp(pricePaisa: Paisa, mrpPaisa: Paisa | null): number {
  assertSafeInt(pricePaisa, "paisa");
  if (mrpPaisa === null) return 0;
  assertSafeInt(mrpPaisa, "paisa");
  if (mrpPaisa <= 0 || pricePaisa >= mrpPaisa) return 0;
  return Math.floor(((mrpPaisa - pricePaisa) * 10_000) / mrpPaisa);
}

/** "15", "7.5" or "7.25": basis points as a percentage, the way `parsePercentBp()` reads it. */
export function formatPercentBp(basisPoints: number): string {
  assertSafeInt(basisPoints, "basisPoints");
  if (basisPoints < 0) throw new RangeError("basis points cannot be negative");
  const whole = Math.trunc(basisPoints / 100);
  const fraction = basisPoints % 100;
  if (fraction === 0) return String(whole);
  return `${whole}.${String(fraction).padStart(2, "0").replace(/0$/, "")}`;
}

/**
 * Like `formatPercentBp`, for a value that may be negative (a margin, a variance): "-4.5",
 * "4.5". The plain hyphen keeps CSV cells numeric. `formatPercentBp` stays strict for rates.
 */
export function formatSignedPercentBp(basisPoints: number): string {
  assertSafeInt(basisPoints, "basisPoints");
  return basisPoints < 0 ? `-${formatPercentBp(-basisPoints)}` : formatPercentBp(basisPoints);
}

/** A change, with its direction: "+4.5%", "−4.5%" (minus sign), "0%". */
export function formatPercentChangeBp(basisPoints: number): string {
  assertSafeInt(basisPoints, "basisPoints");
  if (basisPoints === 0) return "0%";
  const sign = basisPoints > 0 ? "+" : "\u2212";
  return `${sign}${formatPercentBp(Math.abs(basisPoints))}%`;
}

/** "1.250" for weighed goods, "2" for whole pieces. */
export function formatQty(qty: MilliQty): string {
  const sign = qty < 0 ? "-" : "";
  const abs = Math.abs(qty);
  const whole = Math.trunc(abs / MILLI);
  const fraction = abs % MILLI;
  return fraction === 0
    ? `${sign}${whole}`
    : `${sign}${whole}.${String(fraction).padStart(3, "0")}`;
}

/** Parse a percentage such as "15", "7.5" or "7.50%" into basis points (7.5% = 750). */
export function parsePercentBp(input: string): number {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?%?$/.exec(input.trim());
  if (!match) throw new RangeError(`invalid percentage: "${input}"`);
  const [, whole = "0", fraction = ""] = match;
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (value > 10_000) throw new RangeError(`percentage above 100: "${input}"`);
  return value;
}
