/**
 * MKT-03/04/08 (task 7.6, D-168): one-off campaigns to a segment and automations started by
 * customer events, on any message channel, with personal coupons, throttled sending and consent
 * (opt-out) checked for every message.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  instantSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  textSchema,
} from "./common";
import {
  AUTOMATION_TRIGGERS,
  CAMPAIGN_STATUSES,
  type AutomationTrigger,
  type CampaignStatus,
} from "./crm";
import { MESSAGE_CHANNELS, type MessageChannel } from "./integrations";
import {
  CAMPAIGN_ACTIONS,
  CAMPAIGN_MESSAGE_STATUSES,
  unknownPlaceholders,
  type CAMPAIGN_MESSAGE_HOLDS,
  type CAMPAIGN_PLACEHOLDERS,
  type CAMPAIGN_SKIP_REASONS,
} from "../constants/campaigns";
export {
  AUTOMATION_TIMING,
  CAMPAIGN_ACTIONS,
  CAMPAIGN_MESSAGE_HOLDS,
  CAMPAIGN_MESSAGE_HOLD_LABELS,
  CAMPAIGN_MESSAGE_STATUSES,
  CAMPAIGN_PLACEHOLDERS,
  CAMPAIGN_SKIP_REASONS,
  CAMPAIGN_SKIP_REASON_LABELS,
  renderCampaignText,
  unknownPlaceholders,
} from "../constants/campaigns";
export type CampaignPlaceholder = (typeof CAMPAIGN_PLACEHOLDERS)[number];

const campaignText = z
  .string()
  .trim()
  .min(1)
  .max(600)
  .superRefine((text, ctx) => {
    const unknown = unknownPlaceholders(text);
    if (unknown.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: `Unknown placeholder: ${unknown.map((name) => `{${name}}`).join(", ")}`,
      });
    }
  });

/** Shared by campaigns and automations: what is sent and how. */
const messageShape = {
  channel: z.enum(MESSAGE_CHANNELS),
  /** Try SMS when the first channel cannot reach the customer. */
  fallbackToSms: z.boolean().default(false),
  /** E-mail subject; the shop's name when left out. */
  subject: nullableTextSchema(120).default(null),
  text: campaignText,
  /** MKT-08: a coupon-only promotion; each recipient gets a personal `{coupon}`. */
  promotionId: idSchema.nullable().default(null),
  couponValidDays: z.int().min(1).max(365).default(14),
};

function couponNeedsPlaceholder(body: { promotionId: string | null; text: string }): boolean {
  return body.promotionId === null || body.text.includes("{coupon}");
}
const COUPON_PLACEHOLDER = {
  error: "Put {coupon} in the text so customers see their code",
  path: ["text"],
};

// Campaigns (MKT-03) -----------------------------------------------------------------------------

const campaignShape = {
  name: textSchema(80),
  segmentId: idSchema,
  ...messageShape,
  /** Null: send as soon as it is launched. */
  scheduledAt: instantSchema.nullable().default(null),
  /** Messages a minute; the setting `sms.campaignPerMinute` when left out. */
  throttlePerMinute: z.int().min(1).max(1000).nullable().default(null),
};
export const campaignBodySchema = z
  .strictObject(campaignShape)
  .refine(couponNeedsPlaceholder, COUPON_PLACEHOLDER);
export const createCampaignBodySchema = z
  .strictObject({ id: idSchema, ...campaignShape })
  .refine(couponNeedsPlaceholder, COUPON_PLACEHOLDER);

export const campaignListQuerySchema = listQuerySchema({
  sort: ["createdAt", "scheduledAt", "name"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(CAMPAIGN_STATUSES).optional(),
    channel: z.enum(MESSAGE_CHANNELS).optional(),
    q: z.string().trim().max(80).optional(),
  },
});
export type CampaignAction = (typeof CAMPAIGN_ACTIONS)[number];
export const campaignActionBodySchema = z.strictObject({ action: z.enum(CAMPAIGN_ACTIONS) });
export type CampaignMessageStatus = (typeof CAMPAIGN_MESSAGE_STATUSES)[number];
export type CampaignSkipReason = (typeof CAMPAIGN_SKIP_REASONS)[number];

export interface CampaignStatsDto {
  readonly recipients: number;
  readonly queued: number;
  readonly sent: number;
  readonly failed: number;
  readonly skipped: number;
  readonly costPaisa: number;
  /** Personal coupons used at least once (MKT-08/09). */
  readonly couponsRedeemed: number;
}

export interface CampaignDto {
  readonly id: string;
  readonly name: string;
  readonly segment: { readonly id: string; readonly name: string };
  readonly channel: MessageChannel;
  readonly fallbackToSms: boolean;
  readonly subject: string | null;
  readonly text: string;
  readonly promotion: { readonly id: string; readonly name: string } | null;
  readonly couponValidDays: number;
  readonly scheduledAt: string | null;
  readonly throttlePerMinute: number | null;
  readonly status: CampaignStatus;
  readonly stats: CampaignStatsDto;
  readonly launchedBy: { readonly id: string; readonly name: string } | null;
  readonly launchedAt: string | null;
  readonly completedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const campaignMessageQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "createdAt",
  filters: { status: z.enum(CAMPAIGN_MESSAGE_STATUSES).optional() },
});

export interface CampaignMessageDto {
  readonly id: string;
  readonly customer: { readonly id: string; readonly name: string };
  readonly status: CampaignMessageStatus;
  readonly skipReason: CampaignSkipReason | null;
  /** The channel it went out on (after a fallback, SMS). */
  readonly channel: MessageChannel | null;
  readonly couponCode: string | null;
  readonly error: string | null;
  /** The message in the unified log (`GET /messages`). */
  readonly messageId: string | null;
  /** NTF-06 (D-212): not sent before this (a second promotional message that day). */
  readonly notBefore: string | null;
  /**
   * Why a queued message is waiting now: outside the promotional send window, or the one-a-day
   * cap per customer; null when it is not held.
   */
  readonly heldBy: CampaignMessageHold | null;
  readonly sentAt: string | null;
}
export type CampaignMessageHold = (typeof CAMPAIGN_MESSAGE_HOLDS)[number];

const automationShape = {
  name: textSchema(80),
  trigger: z.enum(AUTOMATION_TRIGGERS),
  /** Days or hours (see `AUTOMATION_TIMING`); ignored by triggers without timing. */
  delay: z.int().min(1).max(365).default(1),
  /** Only customers in this segment. */
  segmentId: idSchema.nullable().default(null),
  ...messageShape,
  isActive: z.boolean().default(false),
};
export const automationBodySchema = z
  .strictObject(automationShape)
  .refine(couponNeedsPlaceholder, COUPON_PLACEHOLDER);
export const createAutomationBodySchema = z
  .strictObject({ id: idSchema, ...automationShape })
  .refine(couponNeedsPlaceholder, COUPON_PLACEHOLDER);

export const automationListQuerySchema = listQuerySchema({
  sort: ["name", "createdAt"],
  defaultSort: "name",
  filters: {
    trigger: z.enum(AUTOMATION_TRIGGERS).optional(),
    active: z.enum(["active", "inactive", "all"]).default("all"),
  },
});

export interface AutomationDto {
  readonly id: string;
  readonly name: string;
  readonly trigger: AutomationTrigger;
  readonly delay: number;
  readonly segment: { readonly id: string; readonly name: string } | null;
  readonly channel: MessageChannel;
  readonly fallbackToSms: boolean;
  readonly subject: string | null;
  readonly text: string;
  readonly promotion: { readonly id: string; readonly name: string } | null;
  readonly couponValidDays: number;
  readonly isActive: boolean;
  /** Messages of the last 30 days. */
  readonly stats: CampaignStatsDto;
  readonly lastRunAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const automationMessageQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(CAMPAIGN_MESSAGE_STATUSES).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

// Unsubscribe (opt-out) --------------------------------------------------------------------------

/** Stop marketing on every channel (default, the safer reading) or only on the link's channel. */
export const unsubscribeBodySchema = z.strictObject({
  everyChannel: z.boolean().default(true),
});

/** The public unsubscribe link's answer. */
export interface UnsubscribeResultDto {
  readonly shop: string;
  readonly channel: MessageChannel | null;
  readonly unsubscribed: boolean;
}
