/**
 * Signed percentages for values that may be negative (changes, margins, variances). Kept apart
 * from `money.ts`, which nearly every page loads, so only the pages that show them pay for them.
 * `formatPercentBp` refuses anything but a safe integer.
 */
import { formatPercentBp } from "./money";

/**
 * Like `formatPercentBp`, for a value that may be negative (a margin, a variance): "-4.5",
 * "4.5". The plain hyphen keeps CSV cells numeric. `formatPercentBp` stays strict for rates.
 */
export function formatSignedPercentBp(basisPoints: number): string {
  return basisPoints < 0 ? `-${formatPercentBp(-basisPoints)}` : formatPercentBp(basisPoints);
}

/** A change, with its direction: "+4.5%", "−4.5%" (minus sign), "0%". */
export function formatPercentChangeBp(basisPoints: number): string {
  if (basisPoints === 0) return "0%";
  const sign = basisPoints > 0 ? "+" : "\u2212";
  return `${sign}${formatPercentBp(Math.abs(basisPoints))}%`;
}
