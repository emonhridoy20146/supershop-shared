/**
 * Receiving checks (task 6.E3): label-data verification at receiving (PUR-12, D-148). The
 * receiver records what the label says; `labelIssues` compares it with the product master and
 * the rules, so the API and the screens agree on what is non-compliant.
 */
import { z } from "zod";

import { businessDateSchema, nullableTextSchema, positivePaisaSchema } from "./common";
import type { UserRefDto } from "./purchasing";
import { type LABEL_ISSUES } from "../constants/receiving";
export {
  LABEL_ISSUES,
  LABEL_ISSUE_LABELS,
  labelIssues,
  shortDatedBefore,
} from "../constants/receiving";
export type LabelIssue = (typeof LABEL_ISSUES)[number];

const registrationNoSchema = z.string().trim().min(1).max(60).nullable().default(null);

/** What the label of one receipt line says. */
export const labelCheckBodySchema = z.strictObject({
  mrpPaisa: positivePaisaSchema.nullable().default(null),
  mfgDate: businessDateSchema.nullable().default(null),
  expiryDate: businessDateSchema.nullable().default(null),
  bstiNo: registrationNoSchema,
  bfsaNo: registrationNoSchema,
  note: nullableTextSchema(300).default(null),
});
export type LabelCheckBody = z.input<typeof labelCheckBodySchema>;

export interface LabelCheckDto {
  readonly goodsReceiptItemId: string;
  readonly lineNo: number;
  readonly mrpPaisa: number | null;
  readonly mfgDate: string | null;
  readonly expiryDate: string | null;
  readonly bstiNo: string | null;
  readonly bfsaNo: string | null;
  readonly note: string | null;
  readonly issues: readonly LabelIssue[];
  readonly compliant: boolean;
  readonly checkedAt: string;
  readonly checkedBy: UserRefDto | null;
}
