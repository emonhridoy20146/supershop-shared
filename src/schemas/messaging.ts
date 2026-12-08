/**
 * Messaging channels (task 7.5, INT-04, D-166): SMS (with a second gateway as failover), email,
 * push and WhatsApp behind one dispatcher; consent per purpose and channel (CUS-07) with an
 * append-only history; one message log over every channel. Stored values: add new ones, never
 * rename one.
 */
import { z } from "zod";
import { maskPhone } from "../phone";
import {
  businessDateSchema,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
} from "./common";
import { CONSENT_ACTIONS, CONSENT_PURPOSES, type ConsentAction, type ConsentPurpose } from "./crm";
import {
  MESSAGE_CHANNELS,
  MESSAGE_STATUSES,
  type MessageChannel,
  type MessageStatus,
} from "./integrations";
import { guardianSchema, type GuardianRelationship } from "./privacy";
import { SMS_PURPOSES, SMS_TEMPLATE_KEYS, type SmsPurpose, type SmsTemplateKey } from "./sms";

// Consent (CUS-07) -------------------------------------------------------------------------------

/**
 * Without any record: messages needed to serve the customer (receipts, orders, dues) may be sent;
 * marketing, profiling and loyalty need a recorded "yes" (opt-in, the stricter reading).
 */
export const CONSENT_DEFAULTS: Readonly<Record<ConsentPurpose, boolean>> = {
  fulfilment: true,
  marketing: false,
  profiling: false,
  loyalty: false,
};

export const CONSENT_SOURCES = [
  "counter",
  "online",
  "app",
  "staff",
  "paper_form",
  "import",
  "sms_reply",
  "whatsapp_reply",
  "unsubscribe_link",
] as const;
export type ConsentSource = (typeof CONSENT_SOURCES)[number];
export const CONSENT_SOURCE_LABELS: Readonly<Record<ConsentSource, string>> = {
  counter: "At the counter",
  online: "Online shop",
  app: "Mobile app",
  staff: "Recorded by staff",
  paper_form: "Signed paper form",
  import: "Imported",
  sms_reply: "SMS reply",
  whatsapp_reply: "WhatsApp reply",
  unsubscribe_link: "Unsubscribe link",
};

/** The message purpose a template's consent is checked against. */
export function consentPurposeOf(purpose: SmsPurpose): ConsentPurpose | null {
  if (purpose === "otp") return null;
  return purpose === "marketing" ? "marketing" : "fulfilment";
}

export interface ConsentEventLike {
  readonly purpose: ConsentPurpose;
  /** `null`: every channel. */
  readonly channel: MessageChannel | null;
  readonly action: ConsentAction;
  readonly recordedAt: string | Date;
}

/**
 * Whether the customer allows messages of this purpose on this channel: the latest record for the
 * channel, else the latest for every channel, else the default. A later "no" for every channel
 * overrides an earlier "yes" for one channel (and the other way round).
 */
export function consentAllows(
  events: readonly ConsentEventLike[],
  purpose: ConsentPurpose,
  channel: MessageChannel,
): boolean {
  let latest: ConsentEventLike | null = null;
  for (const event of events) {
    if (event.purpose !== purpose) continue;
    if (event.channel !== null && event.channel !== channel) continue;
    if (!latest || new Date(event.recordedAt).getTime() >= new Date(latest.recordedAt).getTime()) {
      latest = event;
    }
  }
  return latest ? latest.action === "grant" : CONSENT_DEFAULTS[purpose];
}

export const recordConsentBodySchema = z.strictObject({
  id: idSchema,
  customerId: idSchema,
  purpose: z.enum(CONSENT_PURPOSES),
  channel: z.enum(MESSAGE_CHANNELS).nullable().default(null),
  action: z.enum(CONSENT_ACTIONS),
  source: z.enum(CONSENT_SOURCES),
  /** The privacy notice the customer saw; the current one when left out. */
  noticeVersion: nullableTextSchema(40).default(null),
  note: nullableTextSchema(300).default(null),
  /** CUS-13 (D-197): the parent or guardian giving it, required for a minor's "yes". */
  guardian: guardianSchema.nullable().default(null),
});
export type RecordConsentBody = z.input<typeof recordConsentBodySchema>;

export const consentQuerySchema = z.strictObject({ customerId: idSchema });

export interface ConsentEventDto {
  readonly id: string;
  readonly purpose: ConsentPurpose;
  readonly channel: MessageChannel | null;
  readonly action: ConsentAction;
  readonly source: ConsentSource;
  readonly noticeVersion: string | null;
  readonly note: string | null;
  readonly recordedBy: { readonly id: string; readonly name: string } | null;
  readonly recordedAt: string;
  /** CUS-13 (D-197): who gave it for a minor; the mobile is masked. */
  readonly guardian?: {
    readonly name: string;
    readonly phone: string;
    readonly relationship: GuardianRelationship;
  } | null;
}

export interface ConsentStateDto {
  readonly purpose: ConsentPurpose;
  readonly channel: MessageChannel;
  readonly allowed: boolean;
  /** False when no record applies and the default is used. */
  readonly recorded: boolean;
}

export interface CustomerConsentsDto {
  readonly customerId: string;
  /** CUS-13 (D-197): under the guardian age today; a "yes" needs a guardian. */
  readonly minor?: boolean;
  /** Every purpose × channel, as the dispatcher would decide now. */
  readonly states: readonly ConsentStateDto[];
  /** Newest first. */
  readonly history: readonly ConsentEventDto[];
}

// Unified message log ----------------------------------------------------------------------------

export const messageLogQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
    channel: z.enum(MESSAGE_CHANNELS).optional(),
    status: z.enum(MESSAGE_STATUSES).optional(),
    purpose: z.enum(SMS_PURPOSES).optional(),
    template: z.enum(SMS_TEMPLATE_KEYS).optional(),
    customerId: idSchema.optional(),
    relatedType: z.string().trim().min(1).max(40).optional(),
    relatedId: idSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface MessageLogDto {
  readonly id: string;
  readonly channel: MessageChannel;
  /** Masked phone or e-mail; a push message shows the device's platform. */
  readonly to: string;
  readonly template: string;
  readonly purpose: SmsPurpose;
  readonly subject: string | null;
  readonly body: string;
  readonly status: MessageStatus;
  readonly provider: string;
  readonly costPaisa: number;
  /** SMS only. */
  readonly segments: number | null;
  readonly error: string | null;
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly relatedType: string | null;
  readonly relatedId: string | null;
  /** The earlier attempt on another channel this message replaced (fallback). */
  readonly fallbackOfId: string | null;
  readonly createdAt: string;
  readonly sentAt: string | null;
  readonly deliveredAt: string | null;
}

/** `ab***@example.com` */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`;
}

/** How an address shows in the log and to staff. */
export function maskAddress(channel: MessageChannel, to: string): string {
  if (channel === "sms" || channel === "whatsapp") return maskPhone(to);
  if (channel === "email") return maskEmail(to);
  return to;
}

// Channels and their set-up ----------------------------------------------------------------------

export interface MessagingChannelDto {
  readonly channel: MessageChannel;
  /** False: messages on this channel are logged as skipped ("not set up"). */
  readonly configured: boolean;
  readonly provider: string;
  /** SMS: the second gateway tried when the first fails. */
  readonly fallbackProvider: string | null;
}

export const testMessageBodySchema = z
  .strictObject({
    channel: z.enum(MESSAGE_CHANNELS),
    /** Phone (SMS, WhatsApp), e-mail address, or a user id (push). */
    to: z.string().trim().min(1).max(254),
    text: z.string().trim().min(1).max(480),
  })
  .superRefine((body, ctx) => {
    if (body.channel === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.to)) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "Enter an e-mail address" });
    }
    if (body.channel === "push" && !idSchema.safeParse(body.to).success) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "Choose a user" });
    }
  });

export interface TestMessageResultDto {
  readonly channel: MessageChannel;
  readonly status: MessageStatus;
  readonly provider: string;
  readonly error: string | null;
}

// WhatsApp templates -----------------------------------------------------------------------------

/**
 * A WhatsApp message must use a template Meta approved. Each of our templates maps to one; its
 * body parameters `{{1}}…{{n}}` are our template's placeholders in their listed order.
 */
export const whatsappTemplateBodySchema = z.strictObject({
  name: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{1,512}$/, { error: "Use the template name as Meta shows it (a-z, 0-9, _)" }),
  language: z
    .string()
    .trim()
    .regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, { error: "Use a language code such as en or en_US" }),
  isActive: z.boolean().default(true),
});

export interface WhatsappTemplateDto {
  readonly key: SmsTemplateKey;
  readonly label: string;
  /** The order of the `{{n}}` body parameters. */
  readonly placeholders: readonly string[];
  readonly name: string | null;
  readonly language: string | null;
  readonly isActive: boolean;
  readonly updatedAt: string | null;
}

/** E-mail subjects; `{shop}` and the template's placeholders may be used. */
export const EMAIL_SUBJECTS: Readonly<Record<SmsTemplateKey, string>> = {
  otp: "{shop}: your sign-in code",
  order_confirmed: "{shop}: order {order} confirmed",
  order_out_for_delivery: "{shop}: order {order} is on its way",
  order_delivered: "{shop}: order {order} delivered",
  due_reminder: "{shop}: payment reminder",
  receipt_link: "{shop}: your receipt {invoice}",
  owner_daily_summary: "{shop}: summary for {date}",
  credit_sale: "{shop}: bill {invoice} on your account",
  credit_payment: "{shop}: payment received",
  credit_statement: "{shop}: statement for {month}",
  order_delayed: "{shop}: order {order} is running late",
  marketing_message: "{shop}: news for you",
  order_payment_link: "{shop}: pay for order {order}",
  order_shipped: "{shop}: order {order} sent by courier",
  order_delivery_code: "{shop}: order {order} is on its way",
  order_schedule_placed: "{shop}: your scheduled order {order}",
  order_schedule_failed: "{shop}: your scheduled order could not be placed",
  analytics_report: "{shop}: {report} — {period}",
  ticket_reply: "{shop}: reply on your request {ticket}",
  warranty_update: "{shop}: service {job} — {status}",
  product_recall: "{shop}: product recall — {product}",
  whatsapp_follow_up: "{shop}: update about your message",
};

// Push devices -----------------------------------------------------------------------------------

export const PUSH_PLATFORMS = ["android", "ios", "web"] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];
export const PUSH_APPS = ["customer", "staff"] as const;
export type PushApp = (typeof PUSH_APPS)[number];

export const registerPushDeviceBodySchema = z.strictObject({
  token: z.string().trim().min(20).max(4096),
  platform: z.enum(PUSH_PLATFORMS),
  app: z.enum(PUSH_APPS),
});

export const removePushDeviceBodySchema = z.strictObject({
  token: z.string().trim().min(20).max(4096),
});

export interface PushDeviceDto {
  readonly id: string;
  readonly platform: PushPlatform;
  readonly app: PushApp;
  readonly createdAt: string;
  readonly lastSeenAt: string;
}
