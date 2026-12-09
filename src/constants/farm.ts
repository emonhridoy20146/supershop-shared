/**
 * Zod-free constants of `schemas/farm.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/farm.ts` re-exports them.
 */
import { divRoundHalfUp, lineAmount, paisa, type MilliQty, type Paisa } from "../money";

export const FARM_GRADES = ["A", "B", "C"] as const;

/** The unit price paid for a grade: benchmark × factor, rounded half-up. */
export function farmUnitPrice(benchmarkPaisa: Paisa, factorBp: number): Paisa {
  return paisa(Number(divRoundHalfUp(BigInt(benchmarkPaisa) * BigInt(factorBp), 10_000n)));
}

/** What a graded line costs: the unit price × the quantity. */
export function farmLineTotal(unitPricePaisa: Paisa, qtyMilli: MilliQty): Paisa {
  return lineAmount(unitPricePaisa, qtyMilli);
}
