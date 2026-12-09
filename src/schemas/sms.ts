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

export const SMS_STATUSES = ["queued", "sent", "delivered", "failed", "skipped"] as const;
export type SmsStatus = (typeof SMS_STATUSES)[number];

/** Transactional messages are always sent within the budget; marketing needs consent. */
export const SMS_PURPOSES = ["otp", "transactional", "marketing"] as const;
export type SmsPurpose = (typeof SMS_PURPOSES)[number];

/**
 * NTF-05: two gateway routes. Masking (the shop's name as the sender) carries sign-in codes and
 * transactional messages; non-masking (a numeric sender) carries promotional ones.
 */
export const SMS_ROUTES = ["masking", "non_masking"] as const;
export type SmsRoute = (typeof SMS_ROUTES)[number];
export const SMS_ROUTE_LABELS: Readonly<Record<SmsRoute, string>> = {
  masking: "Masking (shop name)",
  non_masking: "Non-masking (number)",
};

export function smsRouteFor(purpose: SmsPurpose): SmsRoute {
  return purpose === "marketing" ? "non_masking" : "masking";
}

/** NTF-02: the messages the system sends. Stored values: add new ones, never rename one. */
export const SMS_TEMPLATE_KEYS = [
  "otp",
  "order_confirmed",
  "order_out_for_delivery",
  "order_delivered",
  "due_reminder",
  "receipt_link",
  "owner_daily_summary",
  "credit_sale",
  "credit_payment",
  "credit_statement",
  "order_delayed",
  "marketing_message",
  "order_payment_link",
  "order_shipped",
  "order_delivery_code",
  "order_schedule_placed",
  "order_schedule_failed",
  "analytics_report",
  // SVC-02, 04, 05 (D-182)
  "ticket_reply",
  "warranty_update",
  "product_recall",
  // ONL-26 (D-208)
  "whatsapp_follow_up",
] as const;
export type SmsTemplateKey = (typeof SMS_TEMPLATE_KEYS)[number];

export interface SmsTemplateDefinition {
  readonly label: string;
  readonly purpose: SmsPurpose;
  /** The `{placeholders}` the text may use; the API fills them in. */
  readonly placeholders: readonly string[];
  readonly defaultBody: string;
}

export const SMS_TEMPLATES: Readonly<Record<SmsTemplateKey, SmsTemplateDefinition>> = {
  otp: {
    label: "Sign-in code",
    purpose: "otp",
    placeholders: ["shop", "code", "minutes"],
    defaultBody: "{code} is your {shop} code. It expires in {minutes} minutes. Do not share it.",
  },
  order_confirmed: {
    label: "Order confirmed",
    purpose: "transactional",
    placeholders: ["shop", "name", "order", "total", "slot"],
    defaultBody: "{shop}: Hi {name}, your order {order} of {total} is confirmed. Delivery: {slot}.",
  },
  order_out_for_delivery: {
    label: "Order out for delivery",
    purpose: "transactional",
    placeholders: ["shop", "name", "order", "total", "rider", "link"],
    defaultBody:
      "{shop}: Your order {order} is on its way with {rider}. Please keep {total} ready. Track: {link}",
  },
  order_delivered: {
    label: "Order delivered",
    purpose: "transactional",
    placeholders: ["shop", "name", "order", "total"],
    defaultBody: "{shop}: Your order {order} was delivered. Thank you for shopping with us.",
  },
  due_reminder: {
    label: "Credit due reminder",
    purpose: "transactional",
    placeholders: ["shop", "name", "amount", "due_date", "balance"],
    defaultBody:
      "{shop}: Dear {name}, {amount} on your account is due on {due_date}. Balance {balance}. Thank you.",
  },
  receipt_link: {
    label: "Receipt link",
    purpose: "transactional",
    placeholders: ["shop", "invoice", "total", "link"],
    defaultBody: "{shop}: Receipt {invoice} for {total}: {link}",
  },
  owner_daily_summary: {
    label: "Owner's daily summary",
    purpose: "transactional",
    placeholders: ["shop", "date", "sales", "bills", "cash", "receivable"],
    defaultBody:
      "{shop} {date}: sales {sales} in {bills} bills, cash in hand {cash}, receivable {receivable}.",
  },
  /** CRD-16 */
  credit_sale: {
    label: "Credit sale",
    purpose: "transactional",
    placeholders: ["shop", "name", "invoice", "amount", "balance", "due_date"],
    defaultBody:
      "{shop}: {name}, bill {invoice} of {amount} is on your account. Balance now {balance}, due {due_date}.",
  },
  /** CRD-16 */
  credit_payment: {
    label: "Credit payment received",
    purpose: "transactional",
    placeholders: ["shop", "name", "receipt", "amount", "balance"],
    defaultBody:
      "{shop}: Received {amount} from {name} (receipt {receipt}). Balance now {balance}. Thank you.",
  },
  /** ONL-20 */
  order_delayed: {
    label: "Order running late",
    purpose: "transactional",
    placeholders: ["shop", "name", "order", "eta"],
    defaultBody:
      "{shop}: Sorry {name}, your order {order} is running late. We now expect it by {eta}.",
  },
  /** ONL-14 (D-170): an order keyed by staff, to be paid online. */
  order_payment_link: {
    label: "Pay for an order online",
    purpose: "transactional",
    placeholders: ["shop", "name", "order", "total", "link", "minutes"],
    defaultBody: "{shop}: Pay {total} for order {order} within {minutes} minutes: {link}",
  },
  order_delivery_code: {
    label: "Order out for delivery, with the delivery code",
    purpose: "transactional",
    placeholders: ["shop", "name", "order", "total", "rider", "code", "link"],
    defaultBody:
      "{shop}: Order {order} is on its way with {rider}. Give the rider code {code} at the door. Pay {total}. Track: {link}",
  },
  order_schedule_placed: {
    label: "Scheduled order placed",
    purpose: "transactional",
    placeholders: ["shop", "name", "order", "total", "schedule", "missing"],
    defaultBody:
      '{shop}: Your scheduled order "{schedule}" is placed as {order}, {total}.{missing}',
  },
  order_schedule_failed: {
    label: "Scheduled order not placed",
    purpose: "transactional",
    placeholders: ["shop", "name", "schedule", "reason"],
    defaultBody: '{shop}: Your scheduled order "{schedule}" could not be placed today: {reason}',
  },
  ticket_reply: {
    label: "Reply on a service ticket",
    purpose: "transactional",
    placeholders: ["shop", "name", "ticket", "status", "link"],
    defaultBody:
      "{shop}: We have replied on your request {ticket} ({status}). Read it here: {link}",
  },
  warranty_update: {
    label: "Warranty service update",
    purpose: "transactional",
    placeholders: ["shop", "name", "job", "product", "status"],
    defaultBody: "{shop}: Your {product} (service {job}) is now: {status}.",
  },
  product_recall: {
    label: "Product recall notice",
    purpose: "transactional",
    placeholders: ["shop", "name", "product", "batch", "action"],
    defaultBody:
      "{shop} safety notice: {product} (batch {batch}) you bought is being recalled. {action}",
  },
  /** ONL-26 (D-208): the only WhatsApp message allowed after the 24-hour reply window. */
  whatsapp_follow_up: {
    label: "WhatsApp follow-up (agent console)",
    purpose: "transactional",
    placeholders: ["shop", "name"],
    defaultBody:
      "{shop}: Hi {name}, we have an update about your message. Please reply here to continue.",
  },
  analytics_report: {
    label: "Scheduled analytics report (email)",
    purpose: "transactional",
    placeholders: ["shop", "name", "report", "period", "rows", "link"],
    defaultBody:
      "{shop}: {report} for {period} is attached ({rows} rows). Open it in the analytics workspace: {link}",
  },
  order_shipped: {
    label: "Order sent by courier",
    purpose: "transactional",
    placeholders: ["shop", "name", "order", "total", "courier", "tracking", "link"],
    defaultBody:
      "{shop}: Your order {order} is on its way with {courier}, tracking {tracking}. Pay {total} on delivery. Track: {link}",
  },
  marketing_message: {
    label: "Campaign and automation messages",
    purpose: "marketing",
    placeholders: ["shop", "text", "optout"],
    defaultBody: "{shop}: {text} {optout}",
  },
  /** CRD-17 */
  credit_statement: {
    label: "Monthly credit statement",
    purpose: "transactional",
    placeholders: ["shop", "name", "month", "opening", "purchases", "payments", "balance", "link"],
    defaultBody:
      "{shop} statement {month}: opening {opening}, purchases {purchases}, paid {payments}, balance {balance}. {link}",
  },
};

const PLACEHOLDER = /\{([a-z_]+)\}/g;

/** The placeholders a text uses. */
export function smsPlaceholdersOf(body: string): string[] {
  return [...new Set([...body.matchAll(PLACEHOLDER)].map((match) => match[1] ?? ""))];
}

/** Placeholders in `body` that the template does not offer. */
export function unknownSmsPlaceholders(key: SmsTemplateKey, body: string): string[] {
  const allowed = SMS_TEMPLATES[key].placeholders;
  return smsPlaceholdersOf(body).filter((name) => !allowed.includes(name));
}

/** Fills in the placeholders; one the caller did not give is left empty. */
export function renderSmsTemplate(body: string, values: Readonly<Record<string, string>>): string {
  return body
    .replace(PLACEHOLDER, (_, name: string) => values[name] ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

// GSM 03.38 basic set (and the extension characters, which take two places).
const GSM_BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXTENDED = "^{}\\[~]|€";

/** How many SMS parts a text takes: GSM-7 160 (153 per part), else Unicode 70 (67 per part). */
export function smsSegments(text: string): number {
  let septets = 0;
  for (const character of text) {
    if (GSM_BASIC.includes(character)) septets += 1;
    else if (GSM_EXTENDED.includes(character)) septets += 2;
    else {
      const units = [...text].length;
      return units <= 70 ? 1 : Math.ceil(units / 67);
    }
  }
  return septets <= 160 ? 1 : Math.ceil(septets / 153);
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
