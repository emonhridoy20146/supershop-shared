/**
 * Zod-free constants of `schemas/production.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/production.ts` re-exports them.
 */
import { stockValue, unitCostOf } from "../costing";
import { divRoundHalfUp, milliQty, paisa, type MilliQty, type Paisa } from "../money";
import type { ProductionOrderStatus, RecipeCostLine, RecipeStatus } from "../schemas/production";

const BP = 10_000n;

// Calculations ------------------------------------------------------------------------------------

/**
 * How much of an ingredient a production of `outputMilli` needs: the recipe quantity for a batch
 * of `batchOutputMilli`, scaled, plus its expected process loss (`wastageBp`), half up.
 */
export function ingredientRequirement(input: {
  readonly qtyPerBatchMilli: number;
  readonly wastageBp: number;
  readonly batchOutputMilli: number;
  readonly outputMilli: number;
}): MilliQty {
  if (input.batchOutputMilli <= 0) throw new RangeError("the batch output must be positive");
  if (input.outputMilli < 0 || input.qtyPerBatchMilli < 0) {
    throw new RangeError("quantities cannot be negative");
  }
  const numerator =
    BigInt(input.qtyPerBatchMilli) * (BP + BigInt(input.wastageBp)) * BigInt(input.outputMilli);
  return milliQty(Number(divRoundHalfUp(numerator, BP * BigInt(input.batchOutputMilli))));
}

/** The standard cost of one batch and of one unit of output (lines without a cost count as 0). */
export function recipeCosting(input: {
  readonly batchOutputMilli: number;
  readonly lines: readonly RecipeCostLine[];
}): {
  readonly lines: readonly { readonly grossQtyMilli: MilliQty; readonly amountPaisa: Paisa }[];
  readonly batchCostPaisa: Paisa;
  readonly unitCostPaisa: Paisa;
  readonly missingCosts: number;
} {
  const lines = input.lines.map((line) => {
    const grossQtyMilli = ingredientRequirement({
      qtyPerBatchMilli: line.qtyPerBatchMilli,
      wastageBp: line.wastageBp,
      batchOutputMilli: input.batchOutputMilli,
      outputMilli: input.batchOutputMilli,
    });
    return {
      grossQtyMilli,
      amountPaisa:
        line.unitCostPaisa === null ? paisa(0) : stockValue(grossQtyMilli, line.unitCostPaisa),
    };
  });
  const batchCostPaisa = paisa(lines.reduce((sum, line) => sum + line.amountPaisa, 0));
  return {
    lines,
    batchCostPaisa,
    unitCostPaisa: unitCostOf(batchCostPaisa, input.batchOutputMilli),
    missingCosts: input.lines.filter((line) => line.unitCostPaisa === null).length,
  };
}

/** Actual over planned in basis points (10 000 = 100 %), half up; null without a plan. */
export function yieldBp(actualMilli: number, plannedMilli: number): number | null {
  if (plannedMilli <= 0) return null;
  return Number(divRoundHalfUp(BigInt(actualMilli) * BP, BigInt(plannedMilli)));
}

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The forecast for `targetDate`: the average net sales of the same weekday over the last
 * `lookbackWeeks` weeks before it (days without sales count as 0), half up. The samples used are
 * returned so the plan can show them.
 */
export function weekdayForecast(input: {
  readonly targetDate: string;
  readonly lookbackWeeks: number;
  /** Net sales per business date (missing dates sold nothing). */
  readonly sales: ReadonlyMap<string, number>;
}): {
  readonly forecastMilli: MilliQty;
  readonly samples: readonly { date: string; soldMilli: number }[];
} {
  if (input.lookbackWeeks < 1) throw new RangeError("look back at least one week");
  const samples = Array.from({ length: input.lookbackWeeks }, (_, index) => {
    const date = shiftDate(input.targetDate, -7 * (index + 1));
    return { date, soldMilli: Math.max(input.sales.get(date) ?? 0, 0) };
  });
  const total = samples.reduce((sum, sample) => sum + sample.soldMilli, 0);
  return {
    forecastMilli: milliQty(Number(divRoundHalfUp(BigInt(total), BigInt(input.lookbackWeeks)))),
    samples,
  };
}

/**
 * What to make: the forecast plus the safety margin, less what is on hand and already planned,
 * rounded up to whole batches (0 when nothing is needed).
 */
export function productionSuggestion(input: {
  readonly forecastMilli: number;
  readonly safetyBp: number;
  readonly onHandMilli: number;
  readonly plannedMilli: number;
  readonly batchOutputMilli: number;
}): { readonly needMilli: MilliQty; readonly batches: number; readonly suggestedMilli: MilliQty } {
  if (input.batchOutputMilli <= 0) throw new RangeError("the batch output must be positive");
  const target = Number(
    divRoundHalfUp(BigInt(input.forecastMilli) * (BP + BigInt(input.safetyBp)), BP),
  );
  const need = Math.max(target - Math.max(input.onHandMilli, 0) - input.plannedMilli, 0);
  const batches = need === 0 ? 0 : Math.ceil(need / input.batchOutputMilli);
  return {
    needMilli: milliQty(need),
    batches,
    suggestedMilli: milliQty(batches * input.batchOutputMilli),
  };
}

// Recipes (PRD-01) --------------------------------------------------------------------------------

export const RECIPE_STATUSES = ["draft", "active", "retired"] as const;

export const RECIPE_STATUS_LABELS: Readonly<Record<RecipeStatus, string>> = {
  draft: "Draft",
  active: "In use",
  retired: "Retired",
};

// Production orders (PRD-01) ----------------------------------------------------------------------

export const PRODUCTION_ORDER_STATUSES = [
  "planned",
  "in_progress",
  "completed",
  "cancelled",
] as const;

export const PRODUCTION_ORDER_STATUS_LABELS: Readonly<Record<ProductionOrderStatus, string>> = {
  planned: "Planned",
  in_progress: "In production",
  completed: "Completed",
  cancelled: "Cancelled",
};
