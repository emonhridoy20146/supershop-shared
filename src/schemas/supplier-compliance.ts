/**
 * Supplier portal, part 2 of task 6.E7 (D-152): deductions and charges (SUP-09), withholding
 * certificates (SUP-10) and the supplier's compliance profile — BIN, TIN, trade licence, BFSA,
 * BSTI and PSR with expiry — kept up to date by the supplier and verified by staff (SUP-14).
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
} from "./common";
import { WITHHOLDING_TYPES, type WithholdingType } from "./finance";
import { binSchema, tinSchema } from "./org";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import type { SupplierDocumentState } from "./supplier-portal";
import {
  COMPLIANCE_REQUEST_STATUSES,
  type COMPLIANCE_ITEMS,
  type DEDUCTION_CATEGORIES,
} from "../constants/supplier-compliance";
export {
  CLAIM_DEDUCTION_CATEGORY,
  COMPLIANCE_ITEMS,
  COMPLIANCE_ITEM_LABELS,
  COMPLIANCE_REQUEST_STATUSES,
  DEDUCTION_CATEGORIES,
  DEDUCTION_CATEGORY_LABELS,
  TERM_DEDUCTION_CATEGORY,
  complianceState,
} from "../constants/supplier-compliance";
export type DeductionCategory = (typeof DEDUCTION_CATEGORIES)[number];

export const deductionsQuerySchema = z
  .strictObject({ from: businessDateSchema, to: businessDateSchema })
  .refine(isOrderedDateRange, { error: "The start must not be after the end", path: ["to"] });

export interface PortalDeductionLineDto {
  readonly kind: "debit_note" | "purchase_return";
  readonly id: string;
  readonly number: string;
  readonly businessDate: string;
  readonly branch: BranchRefDto;
  readonly category: DeductionCategory;
  /** The reason, the term it settles, or the claim it settles. */
  readonly description: string;
  readonly amountPaisa: number;
}

export interface PortalDeductionsDto {
  readonly from: string;
  readonly to: string;
  readonly lines: readonly PortalDeductionLineDto[];
  readonly totals: Readonly<Record<DeductionCategory, number>>;
  readonly totalPaisa: number;
  /** Fees and rebates accrued and not yet deducted. */
  readonly pendingAccruals: readonly {
    readonly id: string;
    readonly termName: string;
    readonly category: DeductionCategory;
    readonly periodFrom: string;
    readonly periodTo: string;
    readonly amountPaisa: number;
    readonly settledPaisa: number;
    readonly openPaisa: number;
  }[];
  /** Claims raised against the supplier and not yet settled. */
  readonly openClaims: readonly PortalClaimDto[];
}

export interface PortalClaimDto {
  readonly id: string;
  readonly number: string;
  readonly branch: BranchRefDto;
  readonly type: string;
  readonly category: DeductionCategory;
  readonly status: "raised" | "accepted" | "rejected" | "settled";
  readonly amountPaisa: number;
  readonly acceptedPaisa: number | null;
  readonly description: string;
  readonly refType: string | null;
  readonly refId: string | null;
  readonly raisedAt: string;
  readonly decidedAt: string | null;
}

// SUP-10: withholding certificates ---------------------------------------------------------------

export const portalCertificateListQuerySchema = listQuerySchema({
  sort: ["businessDate"],
  defaultSort: "-businessDate",
  filters: {
    type: z.enum(WITHHOLDING_TYPES).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
});

export interface PortalCertificateDto {
  readonly id: string;
  readonly type: WithholdingType;
  readonly certificateNo: string | null;
  readonly businessDate: string;
  readonly paymentNumber: string | null;
  readonly basePaisa: number;
  readonly rateBp: number;
  readonly amountPaisa: number;
  readonly depositedOn: string | null;
  readonly challanNo: string | null;
}
export type ComplianceItem = (typeof COMPLIANCE_ITEMS)[number];

/** What a supplier asks to change; only the fields sent change. */
export const complianceChangesSchema = z
  .strictObject({
    bin: binSchema.nullable().optional(),
    tin: tinSchema.nullable().optional(),
    tradeLicenceNo: nullableTextSchema(60).optional(),
    tradeLicenceExpiresOn: businessDateSchema.nullable().optional(),
    bfsaRegNo: nullableTextSchema(60).optional(),
    bfsaExpiresOn: businessDateSchema.nullable().optional(),
    bstiLicenceNo: nullableTextSchema(60).optional(),
    bstiExpiresOn: businessDateSchema.nullable().optional(),
    psrValidUntil: businessDateSchema.nullable().optional(),
  })
  .refine((changes) => Object.keys(changes).length > 0, {
    error: "Change at least one item",
  });
export type ComplianceChanges = z.infer<typeof complianceChangesSchema>;
export type ComplianceRequestStatus = (typeof COMPLIANCE_REQUEST_STATUSES)[number];

export const createComplianceRequestBodySchema = z.strictObject({
  id: idSchema,
  changes: complianceChangesSchema,
  /** Supporting documents already uploaded to the supplier's documents. */
  documentIds: z.array(idSchema).max(10).default([]),
  note: nullableTextSchema(500).default(null),
});

export const decideComplianceRequestBodySchema = z
  .strictObject({
    decision: z.enum(["approve", "reject"]),
    note: nullableTextSchema(500).default(null),
  })
  .refine((body) => body.decision === "approve" || body.note !== null, {
    error: "Say why it is rejected",
    path: ["note"],
  });

export const complianceRequestListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    supplierId: idSchema.optional(),
    status: z.enum(COMPLIANCE_REQUEST_STATUSES).optional(),
  },
});

export interface ComplianceItemDto {
  readonly item: ComplianceItem;
  readonly number: string | null;
  readonly expiresOn: string | null;
  /** `no_expiry` when there is a number but no expiry; `missing` when there is nothing. */
  readonly state: SupplierDocumentState | "missing";
}

export interface ComplianceProfileDto {
  readonly supplierId: string;
  readonly items: readonly ComplianceItemDto[];
  readonly pendingRequestId: string | null;
}

export interface ComplianceRequestDto {
  readonly id: string;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly changes: ComplianceChanges;
  /** The values before the request, for the same keys. */
  readonly current: ComplianceChanges;
  readonly documentIds: readonly string[];
  readonly note: string | null;
  readonly status: ComplianceRequestStatus;
  readonly decisionNote: string | null;
  readonly decidedAt: string | null;
  readonly decidedBy: UserRefDto | null;
  readonly createdAt: string;
}
