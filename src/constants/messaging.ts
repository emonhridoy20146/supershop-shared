/**
 * Zod-free constants of `schemas/messaging.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/messaging.ts` re-exports them.
 */
import { maskPhone } from "../phone";
import type { ConsentPurpose } from "../schemas/crm";
import type { MessageChannel } from "../schemas/integrations";
import type { ConsentEventLike, ConsentSource } from "../schemas/messaging";
import type { SmsPurpose, SmsTemplateKey } from "../schemas/sms";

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
  order_substitution: "{shop}: a substitute for order {order}",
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

export const PUSH_APPS = ["customer", "staff"] as const;
