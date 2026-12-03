/**
 * In-house production module (task 6.E11, D-157): recipes (bills of materials) for the bakery and
 * prepared food, production orders that consume ingredients and make finished goods at their full
 * cost (PRD-01), planning from the sales forecast, the daily production sheet and labels with
 * pack and expiry dates (PRD-02).
 *
 * Quantities are milli-units, money paisa; every division rounds half up through BigInt.
 */
import { z } from "zod";
import { stockValue, unitCostOf } from "../costing";
import { divRoundHalfUp, milliQty, paisa, type MilliQty, type Paisa } from "../money";
import {
  basisPointsSchema,
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nonNegativeMilliQtySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import type { RepackLabelDto } from "./inventory";
import type { BranchRefDto, LineVariantDto, UserRefDto } from "./purchasing";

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

export interface RecipeCostLine {
  readonly qtyPerBatchMilli: number;
  readonly wastageBp: number;
  /** Cost per whole unit (average, else last); null when the branch has none. */
  readonly unitCostPaisa: number | null;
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
export type RecipeStatus = (typeof RECIPE_STATUSES)[number];

export const RECIPE_STATUS_LABELS: Readonly<Record<RecipeStatus, string>> = {
  draft: "Draft",
  active: "In use",
  retired: "Retired",
};

const recipeItemSchema = z.strictObject({
  variantId: idSchema,
  /** Net quantity for one batch. */
  qtyMilli: positiveMilliQtySchema,
  /** Expected process loss of this ingredient (trimming, evaporation), up to 50 %. */
  wastageBp: basisPointsSchema.max(5000).default(0),
  note: nullableTextSchema(200).default(null),
});

const recipeContent = {
  name: textSchema(120),
  /** How much one batch makes (e.g. 24 pieces = 24 000). */
  batchOutputQtyMilli: positiveMilliQtySchema,
  /** Days a finished item keeps; null takes the product's shelf life. */
  shelfLifeDays: z.int().min(0).max(3650).nullable().default(null),
  instructions: nullableTextSchema(4000).default(null),
  items: z.array(recipeItemSchema).min(1).max(60),
};

function distinctItems(body: { items: readonly { variantId: string }[] }): boolean {
  return new Set(body.items.map((item) => item.variantId)).size === body.items.length;
}
const distinctIssue = { error: "Each ingredient appears once", path: ["items"] };

export const createRecipeBodySchema = z
  .strictObject({
    id: idSchema,
    code: textSchema(30),
    outputVariantId: idSchema,
    ...recipeContent,
  })
  .refine(distinctItems, distinctIssue)
  .refine((body) => body.items.every((item) => item.variantId !== body.outputVariantId), {
    error: "A recipe cannot use its own product",
    path: ["items"],
  });

/** Replaces a draft's content (an active recipe is changed by revising it). */
export const updateRecipeBodySchema = z
  .strictObject(recipeContent)
  .refine(distinctItems, distinctIssue);

export const reviseRecipeBodySchema = z.strictObject({
  /** The id of the new draft version. */
  id: idSchema,
});

export const retireRecipeBodySchema = z.strictObject({ reason: textSchema(300) });

export const recipeListQuerySchema = listQuerySchema({
  sort: ["code", "name", "createdAt"],
  defaultSort: "code",
  filters: {
    status: z.enum(RECIPE_STATUSES).optional(),
    outputVariantId: idSchema.optional(),
  },
});

export interface RecipeDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly version: number;
  readonly status: RecipeStatus;
  readonly outputVariant: LineVariantDto;
  readonly batchOutputQtyMilli: number;
  readonly shelfLifeDays: number | null;
  readonly instructions: string | null;
  readonly items: readonly {
    readonly lineNo: number;
    readonly variant: LineVariantDto;
    readonly qtyMilli: number;
    readonly wastageBp: number;
    readonly note: string | null;
  }[];
  /** The version this one revises. */
  readonly revisesRecipeId: string | null;
  readonly activatedAt: string | null;
  readonly retiredAt: string | null;
  readonly retireReason: string | null;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
}

export const recipeCostingQuerySchema = z.strictObject({ branchId: idSchema });

/** The standard cost of a recipe at a branch's current costs, against its selling price. */
export interface RecipeCostingDto {
  readonly recipeId: string;
  readonly branch: BranchRefDto;
  readonly batchOutputQtyMilli: number;
  readonly lines: readonly {
    readonly variant: LineVariantDto;
    readonly qtyMilli: number;
    readonly wastageBp: number;
    readonly grossQtyMilli: number;
    readonly unitCostPaisa: number | null;
    readonly amountPaisa: number;
  }[];
  readonly batchCostPaisa: number;
  readonly unitCostPaisa: number;
  /** Ingredients the branch has no cost for (counted as 0). */
  readonly missingCosts: number;
  /** The branch's selling price of the output (VAT inclusive). */
  readonly sellingPricePaisa: number;
  /** (price − unit cost) ÷ price, basis points; null without a price. */
  readonly marginBp: number | null;
}

/** Drafts a Mushak-4.3 declaration from the recipe (D-151). */
export const recipeVatCoefficientBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  effectiveFrom: businessDateSchema,
});

// Production orders (PRD-01) ----------------------------------------------------------------------

export const PRODUCTION_ORDER_STATUSES = [
  "planned",
  "in_progress",
  "completed",
  "cancelled",
] as const;
export type ProductionOrderStatus = (typeof PRODUCTION_ORDER_STATUSES)[number];

export const PRODUCTION_ORDER_STATUS_LABELS: Readonly<Record<ProductionOrderStatus, string>> = {
  planned: "Planned",
  in_progress: "In production",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const createProductionOrderBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  recipeId: idSchema,
  /** Output to make. */
  plannedQtyMilli: positiveMilliQtySchema,
  plannedDate: businessDateSchema,
  /** Where ingredients are taken from and goods put; default the branch's default location. */
  locationId: idSchema.nullable().default(null),
  notes: nullableTextSchema(500).default(null),
});

export const completeProductionOrderBodySchema = z
  .strictObject({
    /** Good units made, which go into stock. */
    outputQtyMilli: positiveMilliQtySchema,
    /** Units made but rejected (burnt, broken); their cost is part of the good units' cost. */
    rejectedQtyMilli: nonNegativeMilliQtySchema.default(milliQty(0)),
    /**
     * What was actually used; omitted = the planned quantities scaled to the units made (good and
     * rejected). Ingredients not in the recipe may be added.
     */
    consumptions: z
      .array(
        z.strictObject({
          variantId: idSchema,
          qtyMilli: nonNegativeMilliQtySchema,
          batchId: idSchema.nullable().default(null),
        }),
      )
      .max(80)
      .optional(),
    batchNo: nullableTextSchema(40).default(null),
    /** Defaults to the production date plus the recipe's (else product's) shelf life. */
    expiryDate: businessDateSchema.nullable().default(null),
    mrpPaisa: nonNegativePaisaSchema.nullable().default(null),
    notes: nullableTextSchema(500).default(null),
  })
  .refine(
    (body) =>
      body.consumptions === undefined ||
      new Set(body.consumptions.map((line) => line.variantId)).size === body.consumptions.length,
    { error: "Each ingredient appears once", path: ["consumptions"] },
  );

export const cancelProductionOrderBodySchema = z.strictObject({ reason: textSchema(300) });

export const productionOrderListQuerySchema = listQuerySchema({
  sort: ["plannedDate", "createdAt"],
  defaultSort: "-plannedDate",
  filters: {
    branchId: idSchema.optional(),
    recipeId: idSchema.optional(),
    status: z.enum([...PRODUCTION_ORDER_STATUSES, "open"]).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
});

export interface ProductionOrderLineDto {
  readonly lineNo: number;
  readonly variant: LineVariantDto;
  /** Needed for the planned output (with expected loss). */
  readonly plannedQtyMilli: number;
  /** Used (once completed). */
  readonly actualQtyMilli: number | null;
  /** What the recipe allows for the units actually made (good + rejected). */
  readonly standardQtyMilli: number | null;
  /** Actual − standard (positive = used more). */
  readonly varianceMilli: number | null;
  readonly inRecipe: boolean;
  /** Present for users who see costs. */
  readonly unitCostPaisa?: number | null;
  readonly valuePaisa?: number | null;
}

export interface ProductionOrderDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly recipe: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly version: number;
  };
  readonly outputVariant: LineVariantDto;
  readonly status: ProductionOrderStatus;
  readonly plannedQtyMilli: number;
  readonly plannedDate: string;
  readonly location: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly lines: readonly ProductionOrderLineDto[];
  readonly output: {
    readonly qtyMilli: number;
    readonly rejectedMilli: number;
    /** Good units against the plan. */
    readonly yieldBp: number | null;
    readonly batch: {
      readonly id: string;
      readonly batchNo: string | null;
      readonly expiryDate: string | null;
    } | null;
    readonly businessDate: string;
    readonly unitCostPaisa?: number;
    readonly valuePaisa?: number;
  } | null;
  readonly notes: string | null;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly completedBy: UserRefDto | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
}

// Planning (PRD-02) ---------------------------------------------------------------------------------

export const productionPlanningConfigSchema = z.strictObject({
  /** Same-weekday history used for the forecast. */
  lookbackWeeks: z.int().min(1).max(12),
  /** Margin over the forecast, basis points. */
  safetyBp: z.int().min(0).max(10_000),
});
export type ProductionPlanningConfig = z.infer<typeof productionPlanningConfigSchema>;

export const productionSuggestionQuerySchema = z.strictObject({
  branchId: idSchema,
  date: businessDateSchema,
});

export interface ProductionSuggestionDto {
  readonly recipe: { readonly id: string; readonly code: string; readonly name: string };
  readonly outputVariant: LineVariantDto;
  readonly batchOutputQtyMilli: number;
  readonly forecastMilli: number;
  readonly samples: readonly { readonly date: string; readonly soldMilli: number }[];
  readonly safetyBp: number;
  readonly onHandMilli: number;
  /** Already on open production orders for the date. */
  readonly plannedMilli: number;
  readonly needMilli: number;
  readonly batches: number;
  readonly suggestedMilli: number;
}

/** Creates the day's planned orders in one go (each idempotent on its id). */
export const createProductionPlanBodySchema = z
  .strictObject({
    branchId: idSchema,
    date: businessDateSchema,
    locationId: idSchema.nullable().default(null),
    lines: z
      .array(
        z.strictObject({
          id: idSchema,
          recipeId: idSchema,
          qtyMilli: positiveMilliQtySchema,
        }),
      )
      .min(1)
      .max(100),
  })
  .refine((body) => new Set(body.lines.map((line) => line.id)).size === body.lines.length, {
    error: "Each order needs its own id",
    path: ["lines"],
  });

export const productionSheetQuerySchema = z.strictObject({
  branchId: idSchema,
  date: businessDateSchema,
});

/** The day's production: its orders and the ingredients they need against stock. */
export interface ProductionSheetDto {
  readonly branch: BranchRefDto;
  readonly date: string;
  readonly orders: readonly ProductionOrderDto[];
  readonly ingredients: readonly {
    readonly variant: LineVariantDto;
    /** Still to be used by the day's planned and in-progress orders. */
    readonly requiredMilli: number;
    readonly onHandMilli: number;
    readonly shortMilli: number;
  }[];
}

/** A finished-goods label: the pack label content plus the ingredients, largest first. */
export interface ProductionLabelDto extends RepackLabelDto {
  readonly ingredients: readonly string[];
  readonly productionOrderNumber: string;
}

// Variance (PRD-01) ---------------------------------------------------------------------------------

export const productionVarianceQuerySchema = z
  .strictObject({
    branchId: idSchema.optional(),
    recipeId: idSchema.optional(),
    from: businessDateSchema,
    to: businessDateSchema,
  })
  .refine((query) => query.from <= query.to, { error: "From is after to", path: ["to"] });

export interface ProductionVarianceDto {
  readonly from: string;
  readonly to: string;
  readonly recipes: readonly {
    readonly recipe: { readonly id: string; readonly code: string; readonly name: string };
    readonly outputVariant: LineVariantDto;
    readonly orders: number;
    readonly plannedMilli: number;
    readonly outputMilli: number;
    readonly rejectedMilli: number;
    readonly yieldBp: number | null;
    /** Present for users who see costs. */
    readonly valuePaisa?: number;
    readonly unitCostPaisa?: number | null;
    readonly ingredients: readonly {
      readonly variant: LineVariantDto;
      readonly standardMilli: number;
      readonly actualMilli: number;
      readonly varianceMilli: number;
      /** Variance over standard, basis points; null without a standard. */
      readonly varianceBp: number | null;
      /** The Mushak-4.3 declaration in force for the output at the branch, scaled to the output. */
      readonly declaredMilli: number | null;
    }[];
  }[];
}
