/**
 * Zod-free constants of `schemas/feedback.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/feedback.ts` re-exports them.
 */
import type { FeedbackSource, ReferralStatus } from "../schemas/crm";

export const FEEDBACK_SOURCE_LABELS: Readonly<Record<FeedbackSource, string>> = {
  sms_link: "Link in a message",
  receipt_qr: "Receipt",
  storefront: "Online shop",
  staff: "Recorded by staff",
};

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

// Referrals (MKT-07) -----------------------------------------------------------------------------

export const REFERRAL_STATUS_LABELS: Readonly<Record<ReferralStatus, string>> = {
  pending: "Waiting for a qualifying purchase",
  qualified: "Qualified",
  rewarded: "Rewarded",
  cancelled: "Cancelled",
};
