/**
 * Farmer procurement (PUR-13, D-148): farmers onboarded without trade papers, a daily benchmark
 * price per product at each collection centre, receiving with grading (price = benchmark × the
 * grade's factor), and payout to the farmer's mobile wallet.
 */
import { z } from "zod";
import { divRoundHalfUp, lineAmount, paisa, type MilliQty, type Paisa } from "../money";
import {
  bdMobileSchema,
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  positiveMilliQtySchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import { MFS_PROVIDERS, type MfsProvider } from "./suppliers";

export const FARM_GRADES = ["A", "B", "C"] as const;
export type FarmGrade = (typeof FARM_GRADES)[number];

/** Grade factors in basis points of the benchmark (10,000 = the full benchmark). */
export type FarmGradeFactors = Readonly<Record<FarmGrade, number>>;

export const farmGradeFactorsSchema = z.strictObject({
  A: z.int().min(0).max(20_000),
  B: z.int().min(0).max(20_000),
  C: z.int().min(0).max(20_000),
});

/** The unit price paid for a grade: benchmark × factor, rounded half-up. */
export function farmUnitPrice(benchmarkPaisa: Paisa, factorBp: number): Paisa {
  return paisa(Number(divRoundHalfUp(BigInt(benchmarkPaisa) * BigInt(factorBp), 10_000n)));
}

/** What a graded line costs: the unit price × the quantity. */
export function farmLineTotal(unitPricePaisa: Paisa, qtyMilli: MilliQty): Paisa {
  return lineAmount(unitPricePaisa, qtyMilli);
}

// Farmers ----------------------------------------------------------------------------------------

/** NID: 10, 13 or 17 digits. */
const nidSchema = z
  .string()
  .trim()
  .regex(/^(\d{10}|\d{13}|\d{17})$/, { error: "An NID has 10, 13 or 17 digits" });

export const createFarmerBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(120),
  phone: bdMobileSchema,
  nidNo: nidSchema.nullable().default(null),
  /** Village, union and upazila. */
  address: textSchema(300),
  mfsProvider: z.enum(MFS_PROVIDERS),
  /** The wallet number payouts go to; the farmer's own phone when not given. */
  mfsNumber: bdMobileSchema.optional(),
  note: nullableTextSchema(300).default(null),
});
export type CreateFarmerBody = z.input<typeof createFarmerBodySchema>;

export const farmerListQuerySchema = listQuerySchema({
  sort: ["name", "code"],
  defaultSort: "name",
  filters: {},
});

export interface FarmerDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly phone: string | null;
  /** Masked to the last four digits without `farm.manage`. */
  readonly nidNo: string | null;
  readonly address: string | null;
  readonly wallet: { readonly provider: MfsProvider; readonly number: string } | null;
  readonly isActive: boolean;
  /** Received and not yet paid. */
  readonly unpaidPaisa: number;
  readonly createdAt: string;
}

// Benchmark prices -------------------------------------------------------------------------------

export const setBenchmarksBodySchema = z.strictObject({
  /** The collection centre. */
  branchId: idSchema,
  /** Defaults to today. */
  priceDate: businessDateSchema.optional(),
  prices: z
    .array(z.strictObject({ variantId: idSchema, pricePaisa: positivePaisaSchema }))
    .min(1)
    .max(200)
    .refine((rows) => new Set(rows.map((row) => row.variantId)).size === rows.length, {
      error: "A product is listed twice",
    }),
});
export type SetBenchmarksBody = z.input<typeof setBenchmarksBodySchema>;

export const benchmarkQuerySchema = z.strictObject({
  branchId: idSchema,
  date: businessDateSchema.optional(),
});

export interface FarmBenchmarkDto {
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly priceDate: string;
  /** Per base unit (kg, litre, piece). */
  readonly pricePaisa: number;
  /** The grade prices it gives. */
  readonly gradePrices: Readonly<Record<FarmGrade, number>>;
  readonly setBy: UserRefDto | null;
}

// Collections ------------------------------------------------------------------------------------

export const createFarmCollectionBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  farmerId: idSchema,
  lines: z
    .array(
      z.strictObject({
        variantId: idSchema,
        grade: z.enum(FARM_GRADES),
        qtyMilli: positiveMilliQtySchema,
      }),
    )
    .min(1)
    .max(50),
  note: nullableTextSchema(300).default(null),
});
export type CreateFarmCollectionBody = z.input<typeof createFarmCollectionBodySchema>;

export const farmCollectionListQuerySchema = listQuerySchema({
  sort: ["collectedOn", "createdAt"],
  defaultSort: "-collectedOn",
  filters: {
    branchId: idSchema.optional(),
    farmerId: idSchema.optional(),
    paid: z.enum(["true", "false"]).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
});

export interface FarmCollectionDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly farmer: { readonly id: string; readonly code: string; readonly name: string };
  readonly collectedOn: string;
  readonly goodsReceipt: { readonly id: string; readonly number: string | null } | null;
  readonly lines: readonly {
    readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
    readonly grade: FarmGrade;
    readonly qtyMilli: number;
    readonly benchmarkPaisa: number;
    readonly gradeFactorBp: number;
    readonly unitPricePaisa: number;
    readonly lineTotalPaisa: number;
  }[];
  readonly totalPaisa: number;
  readonly payoutId: string | null;
  readonly paid: boolean;
  readonly note: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
}

// Payouts ----------------------------------------------------------------------------------------

export const createFarmPayoutBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  /** The centre's MFS wallet account the money leaves from. */
  cashAccountId: idSchema,
  /** Default: every unpaid collection of the centre. */
  collectionIds: z.array(idSchema).min(1).max(500).optional(),
  /** The bulk-disbursement batch reference. */
  reference: textSchema(80),
});
export type CreateFarmPayoutBody = z.input<typeof createFarmPayoutBodySchema>;

/** The payout register (reconciled against the wallet statement). */
export const farmPayoutListQuerySchema = listQuerySchema({
  sort: ["paidOn", "createdAt"],
  defaultSort: "-paidOn",
  filters: {
    branchId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
});

export interface FarmPayoutDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly paidOn: string;
  readonly reference: string;
  readonly totalPaisa: number;
  readonly farmers: readonly {
    readonly farmer: { readonly id: string; readonly code: string; readonly name: string };
    readonly wallet: { readonly provider: MfsProvider; readonly number: string };
    readonly amountPaisa: number;
    readonly supplierPaymentId: string;
    readonly collections: number;
  }[];
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
}
