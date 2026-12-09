/**
 * SMS (NTF-01, NTF-02, NTF-04; phase 5): one gateway behind an adapter, templates, a log with
 * status and cost, and a monthly budget. Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import {
  bdMobileSchema,
  businessDateSchema,
  isOrderedDateRange,
  listQuerySchema,
  ORDERED_RANGE_ERROR,
} from "./common";
import { SMS_PURPOSES, SMS_ROUTES, SMS_STATUSES, SMS_TEMPLATE_KEYS } from "../constants/sms";
export {
  SMS_PURPOSES,
  SMS_ROUTES,
  SMS_ROUTE_LABELS,
  SMS_STATUSES,
  SMS_TEMPLATES,
  SMS_TEMPLATE_KEYS,
  renderSmsTemplate,
  smsPlaceholdersOf,
  smsRouteFor,
  smsSegments,
  unknownSmsPlaceholders,
} from "../constants/sms";
export type SmsStatus = (typeof SMS_STATUSES)[number];
export type SmsPurpose = (typeof SMS_PURPOSES)[number];
export type SmsRoute = (typeof SMS_ROUTES)[number];
export type SmsTemplateKey = (typeof SMS_TEMPLATE_KEYS)[number];

export interface SmsTemplateDefinition {
  readonly label: string;
  readonly purpose: SmsPurpose;
  /** The `{placeholders}` the text may use; the API fills them in. */
  readonly placeholders: readonly string[];
  readonly defaultBody: string;
}

export const smsMessageListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
    status: z.enum(SMS_STATUSES).optional(),
    purpose: z.enum(SMS_PURPOSES).optional(),
    route: z.enum(SMS_ROUTES).optional(),
    template: z.enum(SMS_TEMPLATE_KEYS).optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const smsTemplateKeyParamSchema = z.strictObject({ key: z.enum(SMS_TEMPLATE_KEYS) });

/** `body: null` goes back to the default text. */
export const updateSmsTemplateBodySchema = z.strictObject({
  body: z.string().trim().min(1).max(480).nullable(),
});

export const smsBudgetQuerySchema = z.strictObject({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: "Use a month as YYYY-MM" })
    .optional(),
});

/** Who a receipt link goes to by SMS (POST /sales/:id/receipt-link). */
export const smsRecipientSchema = bdMobileSchema;

export interface SmsMessageDto {
  readonly id: string;
  /** Masked (`0171****678`). */
  readonly toPhone: string;
  readonly template: string;
  readonly purpose: SmsPurpose;
  /** NTF-05. Always set by the API. */
  readonly route?: SmsRoute;
  readonly body: string;
  readonly status: SmsStatus;
  readonly provider: string;
  readonly segments: number;
  readonly costPaisa: number;
  readonly error: string | null;
  readonly relatedType: string | null;
  readonly relatedId: string | null;
  readonly createdAt: string;
  readonly sentAt: string | null;
}

export interface SmsBudgetDto {
  readonly month: string;
  readonly budgetPaisa: number;
  readonly spentPaisa: number;
  readonly remainingPaisa: number;
  /** Spent ÷ budget in basis points; 0 when there is no budget. */
  readonly usedBp: number;
  readonly counts: Readonly<Record<SmsStatus, number>>;
}

export interface SmsTemplateDto {
  readonly key: SmsTemplateKey;
  readonly label: string;
  readonly purpose: SmsPurpose;
  readonly placeholders: readonly string[];
  readonly body: string;
  readonly defaultBody: string;
  readonly isDefault: boolean;
  readonly updatedAt: string | null;
}
