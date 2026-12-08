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

/** What a campaign or automation text may use. */
export const CAMPAIGN_PLACEHOLDERS = [
  "name",
  "shop",
  "coupon",
  "points",
  "tier",
  "feedback",
] as const;
export type CampaignPlaceholder = (typeof CAMPAIGN_PLACEHOLDERS)[number];
const PLACEHOLDER = /\{([a-z_]+)\}/g;

/** Placeholders in the text that are not offered (so a typo is caught before sending). */
export function unknownPlaceholders(text: string): string[] {
  const offered = new Set<string>(CAMPAIGN_PLACEHOLDERS);
  return [...text.matchAll(PLACEHOLDER)].flatMap((match) =>
    match[1] && !offered.has(match[1]) ? [match[1]] : [],
  );
}

/** The text as one customer receives it. */
export function renderCampaignText(
  text: string,
  values: Readonly<Partial<Record<CampaignPlaceholder, string>>>,
): string {
  return text
    .replace(PLACEHOLDER, (_, name: string) => values[name as CampaignPlaceholder] ?? "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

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

export const CAMPAIGN_ACTIONS = ["launch", "pause", "resume", "cancel"] as const;
export type CampaignAction = (typeof CAMPAIGN_ACTIONS)[number];
export const campaignActionBodySchema = z.strictObject({ action: z.enum(CAMPAIGN_ACTIONS) });

/** Per recipient. Stored values: add new ones, never rename one. */
export const CAMPAIGN_MESSAGE_STATUSES = ["queued", "sent", "failed", "skipped"] as const;
export type CampaignMessageStatus = (typeof CAMPAIGN_MESSAGE_STATUSES)[number];
export const CAMPAIGN_SKIP_REASONS = [
  "no_consent",
  "no_address",
  "not_set_up",
  "inactive_customer",
  "cancelled",
  /** NTF-06 (D-212): the number is on the do-not-call list. */
  "do_not_call",
] as const;
export type CampaignSkipReason = (typeof CAMPAIGN_SKIP_REASONS)[number];
export const CAMPAIGN_SKIP_REASON_LABELS: Readonly<Record<CampaignSkipReason, string>> = {
  no_consent: "No marketing consent on this channel",
  no_address: "No phone, e-mail or app on file",
  not_set_up: "Channel not set up",
  inactive_customer: "Customer deactivated",
  cancelled: "Campaign cancelled",
  do_not_call: "Number on the do-not-call list",
};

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

export const CAMPAIGN_MESSAGE_HOLDS = ["window", "daily_cap"] as const;
export type CampaignMessageHold = (typeof CAMPAIGN_MESSAGE_HOLDS)[number];
export const CAMPAIGN_MESSAGE_HOLD_LABELS: Readonly<Record<CampaignMessageHold, string>> = {
  window: "Waiting for the send window",
  daily_cap: "Waiting: one promotional message a day",
};

// Automations (MKT-04) ---------------------------------------------------------------------------

/** Which triggers use `days` / `hours`, and their meaning. */
export const AUTOMATION_TIMING: Readonly<
  Record<AutomationTrigger, { readonly unit: "days" | "hours" | null; readonly hint: string }>
> = {
  birthday: { unit: null, hint: "On the customer's birthday" },
  first_purchase: { unit: null, hint: "The day after the first purchase (welcome)" },
  after_purchase: { unit: "days", hint: "This many days after each purchase" },
  lapsed: { unit: "days", hint: "When the last purchase is this many days old (win-back)" },
  tier_changed: { unit: null, hint: "When the customer moves to another tier" },
  points_expiring: { unit: "days", hint: "This many days before points expire" },
  cart_abandoned: { unit: "hours", hint: "When an online cart has been left this many hours" },
};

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
