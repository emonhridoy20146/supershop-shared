/**
 * PRC-15 / PRC-16 / PRC-19 (D-192): claims on the funders of promotions. A claim gathers the
 * funded share of a branch's promotions (and, for a bank, its reward-point redemptions) over
 * closed days, less what returns gave back. Each source line is claimed once. Banks and MFS
 * providers pay into a bank or wallet account; a supplier or brand is billed back through a
 * supplier claim settled by debit note. What is never paid is written off when the claim is closed.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import type { PromotionFundingSource } from "./promotions";
import type { BranchRefDto, SupplierRefDto, UserRefDto } from "./purchasing";

/** Who pays: every funding source except the shop itself. */
export const FUNDER_CLAIM_SOURCES = ["supplier", "brand", "bank", "mfs"] as const;
export type FunderClaimSource = (typeof FUNDER_CLAIM_SOURCES)[number] & PromotionFundingSource;

export const FUNDER_CLAIM_STATUSES = ["open", "settled", "closed"] as const;
export type FunderClaimStatus = (typeof FUNDER_CLAIM_STATUSES)[number];
export const FUNDER_CLAIM_STATUS_LABELS: Record<FunderClaimStatus, string> = {
  open: "Open",
  settled: "Settled",
  closed: "Closed",
};

/** What a claim line comes from; returns and refunds are negative. */
export const FUNDER_CLAIM_LINE_SOURCES = [
  "sale_promotion",
  "return_promotion",
  "bank_points",
  "bank_points_refund",
] as const;
export type FunderClaimLineSource = (typeof FUNDER_CLAIM_LINE_SOURCES)[number];
export const FUNDER_CLAIM_LINE_SOURCE_LABELS: Record<FunderClaimLineSource, string> = {
  sale_promotion: "Funded discount",
  return_promotion: "Returned: funded discount given back",
  bank_points: "Reward points redeemed",
  bank_points_refund: "Returned: reward points given back",
};

const MAX_NOTE = 500;
const MAX_REFERENCE = 80;

export const createFunderClaimBodySchema = z
  .strictObject({
    /** The claim's id: also the idempotency key. */
    id: idSchema,
    branchId: idSchema.optional(),
    source: z.enum(FUNDER_CLAIM_SOURCES),
    funderId: idSchema,
    /** A brand's share is billed to the supplier that distributes it. */
    supplierId: idSchema.nullable().default(null),
    from: businessDateSchema,
    to: businessDateSchema,
    note: nullableTextSchema(MAX_NOTE).default(null),
  })
  .superRefine((body, ctx) => {
    if (body.from > body.to) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "The end is before the start" });
    }
    if (body.source === "brand" && body.supplierId === null) {
      ctx.addIssue({
        code: "custom",
        path: ["supplierId"],
        message: "Choose the supplier that pays the brand's share",
      });
    }
    if (body.source !== "brand" && body.supplierId !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["supplierId"],
        message: "Only a brand's claim names a supplier",
      });
    }
  });
export type CreateFunderClaimBody = z.input<typeof createFunderClaimBodySchema>;

/** Money a bank or MFS provider paid against a claim. */
export const funderClaimReceiptBodySchema = z.strictObject({
  id: idSchema,
  amountPaisa: z.int().min(1).max(Number.MAX_SAFE_INTEGER),
  cashAccountId: idSchema,
  receivedOn: businessDateSchema,
  reference: nullableTextSchema(MAX_REFERENCE).default(null),
});
export type FunderClaimReceiptBody = z.input<typeof funderClaimReceiptBodySchema>;

/** Closes a bank or MFS claim; what is still unpaid is written off. */
export const closeFunderClaimBodySchema = z.strictObject({
  reason: textSchema(MAX_NOTE),
});

export const funderClaimListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number", "claimedPaisa"],
  defaultSort: "createdAt",
  filters: {
    branchId: idSchema.optional(),
    source: z.enum(FUNDER_CLAIM_SOURCES).optional(),
    funderId: idSchema.optional(),
    status: z.enum(FUNDER_CLAIM_STATUSES).optional(),
  },
});
export type FunderClaimListQuery = z.input<typeof funderClaimListQuerySchema>;

export const funderReconciliationQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
});

export interface FunderClaimLineDto {
  readonly lineNo: number;
  readonly source: FunderClaimLineSource;
  readonly businessDate: string;
  readonly documentNumber: string;
  readonly promotion: { readonly id: string; readonly name: string } | null;
  /** First card digits of a reward-point redemption (never the full number). */
  readonly cardBin: string | null;
  readonly amountPaisa: number;
}

export interface FunderClaimReceiptDto {
  readonly id: string;
  readonly amountPaisa: number;
  readonly cashAccount: { readonly id: string; readonly name: string };
  readonly receivedOn: string;
  readonly reference: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto;
}

export interface FunderClaimDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly source: FunderClaimSource;
  readonly funder: { readonly id: string; readonly name: string };
  /** Supplier and brand claims: the supplier billed, and its supplier claim. */
  readonly supplier: SupplierRefDto | null;
  readonly supplierClaim: {
    readonly id: string;
    readonly number: string;
    readonly status: string;
  } | null;
  readonly from: string;
  readonly to: string;
  readonly claimedPaisa: number;
  readonly receivedPaisa: number;
  readonly writtenOffPaisa: number;
  readonly outstandingPaisa: number;
  readonly lineCount: number;
  readonly status: FunderClaimStatus;
  readonly note: string | null;
  readonly closeReason: string | null;
  readonly createdAt: string;
  readonly createdBy: UserRefDto;
  readonly closedAt: string | null;
  readonly closedBy: UserRefDto | null;
}

export interface FunderClaimDetailDto extends FunderClaimDto {
  readonly lines: readonly FunderClaimLineDto[];
  readonly receipts: readonly FunderClaimReceiptDto[];
}

/** One funder's position at a branch: accrued and not yet claimed, and what claims still await. */
export interface FunderReconciliationRowDto {
  readonly source: FunderClaimSource;
  readonly funder: { readonly id: string; readonly name: string };
  readonly unclaimedPaisa: number;
  readonly claimedPaisa: number;
  readonly receivedPaisa: number;
  readonly writtenOffPaisa: number;
  readonly outstandingPaisa: number;
}

export interface FunderReconciliationDto {
  readonly branch: BranchRefDto;
  readonly rows: readonly FunderReconciliationRowDto[];
  /** Balance of the funder receivable account at the branch. */
  readonly ledgerPaisa: number;
  /** Unclaimed plus outstanding, over all funders. */
  readonly explainedPaisa: number;
  /** Ledger minus explained: anything else in the account (a manual entry) shows here. */
  readonly differencePaisa: number;
}
