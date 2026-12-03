/**
 * Mushak-4.3 input–output coefficient declarations (VAT-13, task 6.E6, D-151).
 *
 * Before supplying an item it produces in-house (bakery, prepared food, own-brand packs), a
 * VAT-registered producer declares to the VAT office what goes into it: each input with its
 * quantity, wastage and cost, and the value added (labour, utilities, overheads, profit). The sum
 * per unit is the declared price; the item is not to be sold below it, excluding VAT.
 *
 * A declaration covers one batch of `outputQtyMilli` units of the output, so small inputs keep
 * their precision; per-unit figures are derived from the batch.
 */
import { z } from "zod";
import {
  MILLI,
  addPaisa,
  divRoundHalfUp,
  lineAmount,
  paisa,
  type MilliQty,
  type Paisa,
} from "../money";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import type { BranchRefDto, UserRefDto } from "./purchasing";

export const VAT_COEFFICIENT_STATUSES = ["draft", "submitted", "superseded", "cancelled"] as const;
export type VatCoefficientStatus = (typeof VAT_COEFFICIENT_STATUSES)[number];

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
export type ValueAdditionKind = (typeof VALUE_ADDITION_KINDS)[number];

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

export interface CoefficientInputCalc {
  readonly qtyMilli: number;
  readonly wastageBp: number;
  readonly unitCostPaisa: number;
}

export interface CoefficientInputLine {
  /** Net quantity plus wastage, rounded half up to a milli-unit. */
  readonly grossQtyMilli: MilliQty;
  readonly amountPaisa: Paisa;
}

export interface CoefficientTotals {
  readonly inputs: readonly CoefficientInputLine[];
  readonly inputTotalPaisa: Paisa;
  readonly valueAdditionTotalPaisa: Paisa;
  readonly batchTotalPaisa: Paisa;
  /** The declared price of one unit of the output, excluding VAT. */
  readonly unitPricePaisa: Paisa;
  /** Value added as a share of the declared price. */
  readonly valueAdditionBp: number;
}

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

const coefficientInputSchema = z.strictObject({
  variantId: idSchema,
  /** Net quantity used for the whole batch, in the input's own unit. */
  qtyMilli: positiveMilliQtySchema,
  wastageBp: z.int().min(0).max(MAX_WASTAGE_BP).default(0),
  /** Cost per unit excluding VAT; the branch's average (else last) cost when left out. */
  unitCostPaisa: nonNegativePaisaSchema.optional(),
});

const valueAdditionSchema = z.strictObject({
  kind: z.enum(VALUE_ADDITION_KINDS),
  description: nullableTextSchema(120).default(null),
  /** For the whole batch. */
  amountPaisa: nonNegativePaisaSchema,
});

const declarationFields = {
  /** The production unit (branch) that makes the item. */
  branchId: idSchema,
  outputVariantId: idSchema,
  /** The batch the figures are for, in the output's unit. */
  outputQtyMilli: positiveMilliQtySchema,
  effectiveFrom: businessDateSchema,
  inputs: z.array(coefficientInputSchema).min(1).max(100),
  valueAdditions: z.array(valueAdditionSchema).max(20).default([]),
  note: nullableTextSchema(500).default(null),
};

function distinctInputs(body: {
  inputs: readonly { variantId: string }[];
  outputVariantId: string;
}): boolean {
  const ids = body.inputs.map((line) => line.variantId);
  return new Set(ids).size === ids.length && !ids.includes(body.outputVariantId);
}
const distinctInputsIssue = {
  error: "List each input once, and not the item itself",
  path: ["inputs"],
};

export const createVatCoefficientBodySchema = z
  .strictObject({ id: idSchema, ...declarationFields })
  .refine(distinctInputs, distinctInputsIssue);
export type CreateVatCoefficientBody = z.input<typeof createVatCoefficientBodySchema>;

/** Replaces a draft's content (only a draft changes). */
export const updateVatCoefficientBodySchema = z
  .strictObject(declarationFields)
  .refine(distinctInputs, distinctInputsIssue);
export type UpdateVatCoefficientBody = z.input<typeof updateVatCoefficientBodySchema>;

export const submitVatCoefficientBodySchema = z.strictObject({
  /** The day it was lodged with the VAT office. */
  submittedOn: businessDateSchema,
  /** The VAT office's receipt or reference number. */
  reference: textSchema(60),
});

export const cancelVatCoefficientBodySchema = z.strictObject({
  reason: textSchema(300),
});

export const vatCoefficientListQuerySchema = listQuerySchema({
  sort: ["effectiveFrom", "createdAt"],
  defaultSort: "-effectiveFrom",
  filters: {
    branchId: idSchema.optional(),
    outputVariantId: idSchema.optional(),
    status: z.enum(VAT_COEFFICIENT_STATUSES).optional(),
  },
});

export const vatCoefficientPriceCheckQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
});

export interface VatCoefficientVariantRefDto {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly unit: string | null;
}

export interface VatCoefficientDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly legalEntity: { readonly id: string; readonly name: string; readonly bin: string | null };
  readonly output: VatCoefficientVariantRefDto;
  readonly outputQtyMilli: number;
  readonly vatRateBp: number;
  readonly effectiveFrom: string;
  readonly status: VatCoefficientStatus;
  readonly inputs: readonly {
    readonly lineNo: number;
    readonly variant: VatCoefficientVariantRefDto;
    readonly qtyMilli: number;
    readonly wastageBp: number;
    readonly grossQtyMilli: number;
    readonly unitCostPaisa: number;
    readonly amountPaisa: number;
  }[];
  readonly valueAdditions: readonly {
    readonly lineNo: number;
    readonly kind: ValueAdditionKind;
    readonly description: string | null;
    readonly amountPaisa: number;
  }[];
  readonly inputTotalPaisa: number;
  readonly valueAdditionTotalPaisa: number;
  readonly batchTotalPaisa: number;
  readonly unitPricePaisa: number;
  readonly valueAdditionBp: number;
  readonly note: string | null;
  readonly submittedOn: string | null;
  readonly submissionRef: string | null;
  readonly supersededById: string | null;
  readonly cancelReason: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
  readonly submittedBy: UserRefDto | null;
  readonly updatedAt: string;
}

export interface VatCoefficientPriceCheckRowDto {
  readonly coefficientId: string;
  readonly branch: BranchRefDto;
  readonly output: VatCoefficientVariantRefDto;
  readonly declaredUnitPricePaisa: number;
  /** The branch's selling price, VAT included. */
  readonly sellingPricePaisa: number;
  readonly sellingPriceExVatPaisa: number;
  /** Selling ex VAT minus declared; negative means sold below the declared price. */
  readonly differencePaisa: number;
  readonly belowDeclared: boolean;
}
