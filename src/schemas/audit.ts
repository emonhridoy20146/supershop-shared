/** Requests and responses of /audit (ADM-01). */
import { z } from "zod";
import { isAuditAction, isAuditEntityType } from "../audit";
import {
  dateRangeQueryShape,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  ORDERED_RANGE_ERROR,
} from "./common";

export const auditListQuerySchema = listQuerySchema({
  sort: ["at"],
  defaultSort: "-at",
  filters: {
    ...dateRangeQueryShape,
    actorId: idSchema.optional(),
    branchId: idSchema.optional(),
    entityId: idSchema.optional(),
    action: z.string().refine(isAuditAction, { error: "Unknown action" }).optional(),
    entityType: z.string().refine(isAuditEntityType, { error: "Unknown entity type" }).optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);
export type AuditListQuery = z.input<typeof auditListQuerySchema>;

export interface AuditEntryDto {
  readonly id: string;
  readonly seq: number;
  readonly at: string;
  readonly actor: { readonly id: string; readonly name: string } | null;
  readonly actorRole: string | null;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly terminalId: string | null;
  readonly ip: string | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly reason: string | null;
  readonly requestId: string | null;
}

export interface AuditEntryDetailDto extends AuditEntryDto {
  readonly userAgent: string | null;
  readonly before: unknown;
  readonly after: unknown;
  readonly prevHash: string;
  readonly hash: string;
}

export type AuditChainProblem = "missing_row" | "broken_link" | "altered_row" | "head_mismatch";

export interface AuditVerificationDto {
  readonly ok: boolean;
  readonly checkedRows: number;
  readonly lastSeq: number;
  readonly problem: { readonly seq: number; readonly kind: AuditChainProblem } | null;
  readonly verifiedAt: string;
}
