/**
 * MKT-10 (task 7.6, D-168): customer feedback — NPS (0–10), a 1–5 rating and a comment — by a
 * personal SMS/e-mail link after a purchase, from the receipt, or typed in by staff; NPS summary.
 * MKT-07: the referral programme with its reward rules.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
} from "./common";
import {
  FEEDBACK_SOURCES,
  REFERRAL_STATUSES,
  type FeedbackSource,
  type ReferralStatus,
} from "./crm";

export const FEEDBACK_SOURCE_LABELS: Readonly<Record<FeedbackSource, string>> = {
  sms_link: "Link in a message",
  receipt_qr: "Receipt",
  storefront: "Online shop",
  staff: "Recorded by staff",
};

const answerShape = {
  /** "How likely are you to recommend us?" 0–10. */
  nps: z.int().min(0).max(10).nullable().default(null),
  /** 1–5 stars. */
  rating: z.int().min(1).max(5).nullable().default(null),
  comment: nullableTextSchema(1000).default(null),
};
const ANSWER_SOMETHING = { error: "Give a score, a rating or a comment", path: ["nps"] };
const answered = (body: { nps: number | null; rating: number | null; comment: string | null }) =>
  body.nps !== null || body.rating !== null || body.comment !== null;

/** The public form behind a feedback link. */
export const feedbackAnswerBodySchema = z
  .strictObject(answerShape)
  .refine(answered, ANSWER_SOMETHING);

export const recordFeedbackBodySchema = z
  .strictObject({
    id: idSchema,
    branchId: idSchema,
    customerId: idSchema.nullable().default(null),
    saleId: idSchema.nullable().default(null),
    source: z.enum(["staff", "receipt_qr"]).default("staff"),
    ...answerShape,
  })
  .refine(answered, ANSWER_SOMETHING);

export interface FeedbackFormDto {
  readonly shop: string;
  readonly branch: string;
  /** The bill or order the feedback is about. */
  readonly reference: string | null;
  readonly customerName: string | null;
  readonly answered: boolean;
  readonly expired: boolean;
}

/** NPS bands: 9–10 promoters, 7–8 passives, 0–6 detractors. */
export function npsBand(score: number): "promoter" | "passive" | "detractor" {
  if (score >= 9) return "promoter";
  if (score >= 7) return "passive";
  return "detractor";
}

/** Net Promoter Score −100…100, rounded half up; null without answers. */
export function netPromoterScore(
  promoters: number,
  detractors: number,
  responses: number,
): number | null {
  if (responses === 0) return null;
  const scaled = (promoters - detractors) * 100;
  const sign = scaled < 0 ? -1 : 1;
  return sign * Math.floor((Math.abs(scaled) * 2 + responses) / (2 * responses));
}

export const feedbackListQuerySchema = listQuerySchema({
  sort: ["createdAt", "nps", "rating"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    customerId: idSchema.optional(),
    source: z.enum(FEEDBACK_SOURCES).optional(),
    band: z.enum(["promoter", "passive", "detractor"]).optional(),
    maxRating: z.coerce.number().pipe(z.int().min(1).max(5)).optional(),
    withComment: z.enum(["true", "false"]).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const feedbackSummaryQuerySchema = z
  .strictObject({
    branchId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface FeedbackDto {
  readonly id: string;
  /** Null for business-wide feedback (no sale or home branch to tie it to). */
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly sale: { readonly id: string; readonly number: string } | null;
  readonly source: FeedbackSource;
  readonly nps: number | null;
  readonly rating: number | null;
  readonly comment: string | null;
  readonly recordedBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

export interface FeedbackSummaryDto {
  readonly responses: number;
  readonly npsResponses: number;
  readonly promoters: number;
  readonly passives: number;
  readonly detractors: number;
  /** −100…100; null without NPS answers. */
  readonly nps: number | null;
  /** Count of each star rating, index 0 = 1 star. */
  readonly ratings: readonly [number, number, number, number, number];
  /** Links sent and answered in the period (response rate). */
  readonly requestsSent: number;
  readonly requestsAnswered: number;
  readonly byBranch: readonly {
    readonly branch: { readonly id: string; readonly code: string; readonly name: string };
    readonly npsResponses: number;
    readonly nps: number | null;
  }[];
}

// Referrals (MKT-07) -----------------------------------------------------------------------------

export const REFERRAL_STATUS_LABELS: Readonly<Record<ReferralStatus, string>> = {
  pending: "Waiting for a qualifying purchase",
  qualified: "Qualified",
  rewarded: "Rewarded",
  cancelled: "Cancelled",
};

export const createReferralBodySchema = z
  .strictObject({
    id: idSchema,
    /** The new customer. */
    refereeId: idSchema,
    /** The referrer's code (as the customer says it) or their id. */
    referrerCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{4,12}$/, { error: "Check the referral code" })
      .nullable()
      .default(null),
    referrerId: idSchema.nullable().default(null),
  })
  .refine((body) => (body.referrerCode === null) !== (body.referrerId === null), {
    error: "Give the referrer's code or choose the referrer",
    path: ["referrerCode"],
  });

export const cancelReferralBodySchema = z.strictObject({
  reason: z.string().trim().min(1).max(300),
});

export const referralListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(REFERRAL_STATUSES).optional(),
    customerId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface ReferralDto {
  readonly id: string;
  readonly referrer: { readonly id: string; readonly name: string; readonly code: string };
  readonly referee: { readonly id: string; readonly name: string; readonly code: string };
  readonly status: ReferralStatus;
  /** The last day a qualifying purchase counts. */
  readonly qualifyBy: string;
  readonly qualifyingSale: { readonly id: string; readonly number: string } | null;
  readonly referrerPoints: number;
  readonly refereePoints: number;
  readonly cancelReason: string | null;
  readonly createdAt: string;
  readonly rewardedAt: string | null;
}

export interface ReferralCodeDto {
  readonly customerId: string;
  readonly code: string;
  readonly referrals: number;
  readonly rewarded: number;
}
