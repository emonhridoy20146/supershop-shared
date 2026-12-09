/**
 * Legal holds (VAT-21, D-241): a hold keeps the records of a subject, for a period, out of every
 * deletion, redaction, anonymisation and archive move until it is released.
 */
import { z } from "zod";
import {
  LEGAL_HOLD_DOCUMENT_TYPES,
  LEGAL_HOLD_REASON_MAX,
  LEGAL_HOLD_REFERENCE_MAX,
  LEGAL_HOLD_STATUSES,
  LEGAL_HOLD_SUBJECTS,
} from "../constants/legal-holds";
import { isOrderedDateRange } from "../limits";
import { businessDateSchema, idSchema, listQuerySchema, textSchema } from "./common";
import type { BranchRefDto, UserRefDto } from "./purchasing";
export {
  LEGAL_HOLD_DOCUMENT_TYPE_LABELS,
  LEGAL_HOLD_DOCUMENT_TYPES,
  LEGAL_HOLD_REASON_MAX,
  LEGAL_HOLD_REFERENCE_MAX,
  LEGAL_HOLD_STATUS_LABELS,
  LEGAL_HOLD_STATUSES,
  LEGAL_HOLD_SUBJECT_LABELS,
  LEGAL_HOLD_SUBJECTS,
} from "../constants/legal-holds";

export type LegalHoldSubject = (typeof LEGAL_HOLD_SUBJECTS)[number];
export type LegalHoldDocumentType = (typeof LEGAL_HOLD_DOCUMENT_TYPES)[number];
export type LegalHoldStatus = (typeof LEGAL_HOLD_STATUSES)[number];

/** A subject other than the whole business names its id; a document also names its type. */
function subjectIssue(body: {
  readonly subjectType: LegalHoldSubject;
  readonly subjectId: string | null;
  readonly documentType: LegalHoldDocumentType | null;
}): { path: string; message: string } | null {
  if (body.subjectType === "business") {
    return body.subjectId === null && body.documentType === null
      ? null
      : { path: "subjectId", message: "A hold on the whole business names no record" };
  }
  if (body.subjectId === null) return { path: "subjectId", message: "Choose what to hold" };
  if (body.subjectType === "document" && body.documentType === null) {
    return { path: "documentType", message: "Choose the kind of document" };
  }
  if (body.subjectType !== "document" && body.documentType !== null) {
    return { path: "documentType", message: "Only a document hold names a document type" };
  }
  return null;
}

export const createLegalHoldBodySchema = z
  .strictObject({
    id: idSchema,
    subjectType: z.enum(LEGAL_HOLD_SUBJECTS),
    subjectId: idSchema.nullable().default(null),
    documentType: z.enum(LEGAL_HOLD_DOCUMENT_TYPES).nullable().default(null),
    /** Records dated from this business date are held. */
    periodFrom: businessDateSchema,
    /** Up to and including this date; null = everything from `periodFrom` on, also new records. */
    periodTo: businessDateSchema.nullable().default(null),
    reference: textSchema(LEGAL_HOLD_REFERENCE_MAX),
    reason: textSchema(LEGAL_HOLD_REASON_MAX),
  })
  .superRefine((body, ctx) => {
    const issue = subjectIssue(body);
    if (issue) ctx.addIssue({ code: "custom", path: [issue.path], message: issue.message });
    if (
      body.periodTo !== null &&
      !isOrderedDateRange({ from: body.periodFrom, to: body.periodTo })
    ) {
      ctx.addIssue({ code: "custom", path: ["periodTo"], message: "Ends before it starts" });
    }
  });
export type CreateLegalHoldBody = z.input<typeof createLegalHoldBodySchema>;

export const releaseLegalHoldBodySchema = z.strictObject({
  reason: textSchema(LEGAL_HOLD_REASON_MAX),
});

export const legalHoldListQuerySchema = listQuerySchema({
  sort: ["placedAt", "periodFrom"],
  defaultSort: "-placedAt",
  filters: {
    status: z.enum([...LEGAL_HOLD_STATUSES, "all"]).default("active"),
    subjectType: z.enum(LEGAL_HOLD_SUBJECTS).optional(),
    subjectId: idSchema.optional(),
  },
});

export interface LegalHoldDto {
  readonly id: string;
  readonly subjectType: LegalHoldSubject;
  readonly documentType: LegalHoldDocumentType | null;
  /** The held record and how it reads ("C000123 · Rahima Begum"); null for the whole business. */
  readonly subject: { readonly id: string; readonly label: string } | null;
  /** The branch the subject belongs to; null when the hold is not about one branch. */
  readonly branch: BranchRefDto | null;
  readonly periodFrom: string;
  readonly periodTo: string | null;
  readonly reference: string;
  readonly reason: string;
  readonly status: LegalHoldStatus;
  readonly placedBy: UserRefDto;
  readonly placedAt: string;
  readonly releasedBy: UserRefDto | null;
  readonly releasedAt: string | null;
  readonly releaseReason: string | null;
}
