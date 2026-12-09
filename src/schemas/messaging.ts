/**
 * Messaging channels (task 7.5, INT-04, D-166): SMS (with a second gateway as failover), email,
 * push and WhatsApp behind one dispatcher; consent per purpose and channel (CUS-07) with an
 * append-only history; one message log over every channel. Stored values: add new ones, never
 * rename one.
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
import { CONSENT_ACTIONS, CONSENT_PURPOSES, type ConsentAction, type ConsentPurpose } from "./crm";
import {
  MESSAGE_CHANNELS,
  MESSAGE_STATUSES,
  type MessageChannel,
  type MessageStatus,
} from "./integrations";
import { guardianSchema, type GuardianRelationship } from "./privacy";
import { SMS_PURPOSES, SMS_TEMPLATE_KEYS, type SmsPurpose, type SmsTemplateKey } from "./sms";
import { CONSENT_SOURCES, PUSH_APPS, PUSH_PLATFORMS } from "../constants/messaging";
export {
  CONSENT_DEFAULTS,
  CONSENT_SOURCES,
  CONSENT_SOURCE_LABELS,
  EMAIL_SUBJECTS,
  PUSH_APPS,
  PUSH_PLATFORMS,
  consentAllows,
  consentPurposeOf,
  maskAddress,
  maskEmail,
} from "../constants/messaging";
export type ConsentSource = (typeof CONSENT_SOURCES)[number];

export interface ConsentEventLike {
  readonly purpose: ConsentPurpose;
  /** `null`: every channel. */
  readonly channel: MessageChannel | null;
  readonly action: ConsentAction;
  readonly recordedAt: string | Date;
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
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];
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
