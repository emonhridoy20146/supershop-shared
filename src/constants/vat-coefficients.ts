/**
 * Zod-free constants of `schemas/vat-coefficients.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/vat-coefficients.ts` re-exports them.
 */
import { MILLI, addPaisa, divRoundHalfUp, lineAmount, paisa, type MilliQty } from "../money";
import type {
  CoefficientInputCalc,
  CoefficientTotals,
  ValueAdditionKind,
} from "../schemas/vat-coefficients";

export const VAT_COEFFICIENT_STATUSES = ["draft", "submitted", "superseded", "cancelled"] as const;

export const VALUE_ADDITION_KINDS = [
  "labour",
  "utilities",
  "rent",
  "packaging",
  "transport",
  "overhead",
  "profit",
  "other",
] as const;

export const VALUE_ADDITION_KIND_LABELS: Readonly<Record<ValueAdditionKind, string>> = {
  labour: "Labour",
  utilities: "Utilities (power, gas, water)",
  rent: "Rent",
  packaging: "Packaging",
  transport: "Transport",
  overhead: "Administrative overhead",
  profit: "Profit",
  other: "Other",
};

/** Wastage is at most half the net quantity again. */
export const MAX_WASTAGE_BP = 5000;

/** The figures of a declaration, from its inputs and value additions (exact integer maths). */
export function coefficientTotals(input: {
  readonly outputQtyMilli: number;
  readonly inputs: readonly CoefficientInputCalc[];
  readonly valueAdditions: readonly { readonly amountPaisa: number }[];
}): CoefficientTotals {
  if (!Number.isSafeInteger(input.outputQtyMilli) || input.outputQtyMilli <= 0) {
    throw new RangeError("outputQtyMilli must be a positive integer");
  }
  const lines = input.inputs.map((line) => {
    const wastage = divRoundHalfUp(BigInt(line.qtyMilli) * BigInt(line.wastageBp), 10_000n);
    const grossQtyMilli = (line.qtyMilli + Number(wastage)) as MilliQty;
    return {
      grossQtyMilli,
      amountPaisa: lineAmount(paisa(line.unitCostPaisa), grossQtyMilli),
    };
  });
  const inputTotalPaisa = addPaisa(paisa(0), ...lines.map((line) => line.amountPaisa));
  const valueAdditionTotalPaisa = addPaisa(
    paisa(0),
    ...input.valueAdditions.map((line) => paisa(line.amountPaisa)),
  );
  const batchTotalPaisa = addPaisa(inputTotalPaisa, valueAdditionTotalPaisa);
  const unitPricePaisa = paisa(
    Number(divRoundHalfUp(BigInt(batchTotalPaisa) * BigInt(MILLI), BigInt(input.outputQtyMilli))),
  );
  const valueAdditionBp =
    batchTotalPaisa === 0
      ? 0
      : Number(divRoundHalfUp(BigInt(valueAdditionTotalPaisa) * 10_000n, BigInt(batchTotalPaisa)));
  return {
    inputs: lines,
    inputTotalPaisa,
    valueAdditionTotalPaisa,
    batchTotalPaisa,
    unitPricePaisa,
    valueAdditionBp,
  };
}
