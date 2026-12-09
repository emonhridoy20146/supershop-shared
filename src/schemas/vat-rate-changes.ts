/**
 * AUTH-16 part 2 (D-189): a product's VAT rate or exemption changes only through a request that
 * two different people approve — a VAT officer and a finance head — neither of them the maker.
 * The second approval applies the change.
 */
import { z } from "zod";
import {
  basisPointsSchema,
  dateRangeQueryShape,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  ORDERED_RANGE_ERROR,
  textSchema,
} from "./common";
import { VAT_APPROVAL_SLOTS, VAT_RATE_CHANGE_STATUSES } from "../constants/vat-rate-changes";
export {
  VAT_APPROVAL_SLOTS,
  VAT_APPROVAL_SLOT_LABELS,
  VAT_RATE_CHANGE_STATUSES,
} from "../constants/vat-rate-changes";
export type VatRateChangeStatus = (typeof VAT_RATE_CHANGE_STATUSES)[number];
export type VatApprovalSlot = (typeof VAT_APPROVAL_SLOTS)[number];

const MAX_REASON = 300;

export const createVatRateChangeBodySchema = z.strictObject({
  id: idSchema,
  productId: idSchema,
  vatRateBp: basisPointsSchema,
  /** VAT-17: exempt supply, distinct from a 0 % rate. */
  vatExempt: z.boolean(),
  reason: textSchema(MAX_REASON),
});
export type CreateVatRateChangeBody = z.input<typeof createVatRateChangeBodySchema>;

export const approveVatRateChangeBodySchema = z.strictObject({
  /** Which of the two approvals this person gives; one person never gives both. */
  as: z.enum(VAT_APPROVAL_SLOTS),
});
export type ApproveVatRateChangeBody = z.input<typeof approveVatRateChangeBodySchema>;

export const rejectVatRateChangeBodySchema = z.strictObject({
  reason: textSchema(MAX_REASON),
});
export type RejectVatRateChangeBody = z.input<typeof rejectVatRateChangeBodySchema>;

export const vatRateChangeListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    productId: idSchema.optional(),
    status: z.enum(VAT_RATE_CHANGE_STATUSES).optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);
export type VatRateChangeListQuery = z.input<typeof vatRateChangeListQuerySchema>;

type PersonRef = { readonly id: string; readonly name: string } | null;

export interface VatRateChangeDto {
  readonly id: string;
  readonly product: { readonly id: string; readonly name: string };
  readonly oldVatRateBp: number;
  readonly oldVatExempt: boolean;
  readonly newVatRateBp: number;
  readonly newVatExempt: boolean;
  readonly reason: string;
  readonly status: VatRateChangeStatus;
  readonly createdBy: PersonRef;
  readonly createdAt: string;
  readonly vatApprovedBy: PersonRef;
  readonly vatApprovedAt: string | null;
  readonly financeApprovedBy: PersonRef;
  readonly financeApprovedAt: string | null;
  readonly rejectedBy: PersonRef;
  readonly rejectedAt: string | null;
  readonly rejectReason: string | null;
  readonly cancelledBy: PersonRef;
  readonly cancelledAt: string | null;
  readonly appliedAt: string | null;
}
