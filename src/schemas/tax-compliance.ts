/**
 * Tax compliance (task 6.E5, D-150): the quarterly withholding return (FIN-18) and the advance
 * tax suppliers collect from the business, kept as an asset until it is adjusted against tax
 * (FIN-20).
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import { WITHHOLDING_TYPES, type WithholdingType } from "./finance";
import type { BranchRefDto, UserRefDto } from "./purchasing";

/** The months of a fiscal-year quarter: fiscal years start in July (Q1 = July–September). */
export function fiscalQuarterRange(
  fiscalYearStart: number,
  quarter: 1 | 2 | 3 | 4,
): { from: string; to: string } {
  const firstMonth = 7 + (quarter - 1) * 3; // 7, 10, 13, 16
  const year = fiscalYearStart + Math.floor((firstMonth - 1) / 12);
  const month = ((firstMonth - 1) % 12) + 1;
  const lastMonth = month + 2;
  const lastDay = new Date(Date.UTC(year, lastMonth, 0)).getUTCDate();
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    from: `${year}-${pad(month)}-01`,
    to: `${year}-${pad(lastMonth)}-${pad(lastDay)}`,
  };
}

export const withholdingReturnQuerySchema = z.strictObject({
  type: z.enum(WITHHOLDING_TYPES),
  fiscalYearStart: z.coerce.number().int().min(2000).max(2200),
  quarter: z.coerce.number().int().min(1).max(4),
  format: z.enum(["json", "xlsx"]).default("json"),
});

export interface WithholdingReturnDto {
  readonly type: WithholdingType;
  readonly fiscalYearStart: number;
  readonly quarter: number;
  readonly from: string;
  readonly to: string;
  readonly rows: readonly {
    readonly certificateNo: string | null;
    readonly businessDate: string;
    readonly supplier: {
      readonly id: string;
      readonly name: string;
      readonly bin: string | null;
      readonly tin: string | null;
    };
    readonly basePaisa: number;
    readonly rateBp: number;
    readonly amountPaisa: number;
    readonly depositedOn: string | null;
    readonly challanNo: string | null;
    readonly depositDueOn: string;
    /** Not deposited by the due date (or still not deposited and past it). */
    readonly late: boolean;
  }[];
  readonly totals: {
    readonly basePaisa: number;
    readonly amountPaisa: number;
    readonly depositedPaisa: number;
    readonly undepositedPaisa: number;
    readonly lateCount: number;
  };
}

// Advance tax (FIN-20) ---------------------------------------------------------------------------

export const ADVANCE_TAX_KINDS = ["collected", "adjusted"] as const;
export type AdvanceTaxKind = (typeof ADVANCE_TAX_KINDS)[number];

/** Advance tax a supplier collected on its invoice: owed to it with the goods, ours to adjust. */
export const recordAdvanceTaxBodySchema = z.strictObject({
  id: idSchema,
  supplierId: idSchema,
  branchId: idSchema,
  amountPaisa: positivePaisaSchema,
  businessDate: businessDateSchema.optional(),
  /** The bill it was charged on, when known. */
  goodsReceiptId: idSchema.nullable().default(null),
  /** The supplier's invoice or challan number. */
  reference: textSchema(60),
  note: nullableTextSchema(300).default(null),
});
export type RecordAdvanceTaxBody = z.input<typeof recordAdvanceTaxBodySchema>;

/** Advance tax claimed against tax payable in a return or assessment. */
export const adjustAdvanceTaxBodySchema = z.strictObject({
  id: idSchema,
  amountPaisa: positivePaisaSchema,
  businessDate: businessDateSchema.optional(),
  /** The return or assessment it was adjusted in. */
  reference: textSchema(60),
  note: nullableTextSchema(300).default(null),
});
export type AdjustAdvanceTaxBody = z.input<typeof adjustAdvanceTaxBodySchema>;

export const advanceTaxListQuerySchema = listQuerySchema({
  sort: ["businessDate"],
  defaultSort: "-businessDate",
  filters: {
    kind: z.enum(ADVANCE_TAX_KINDS).optional(),
    supplierId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
});

export interface AdvanceTaxEntryDto {
  readonly id: string;
  readonly kind: AdvanceTaxKind;
  readonly businessDate: string;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly branch: BranchRefDto | null;
  readonly goodsReceiptId: string | null;
  readonly amountPaisa: number;
  readonly reference: string;
  readonly note: string | null;
  readonly journalEntryId: string;
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
}

export interface AdvanceTaxSummaryDto {
  readonly collectedPaisa: number;
  readonly adjustedPaisa: number;
  /** Still to be adjusted. */
  readonly balancePaisa: number;
}
