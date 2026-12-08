/**
 * CUS-07, CUS-08 and CUS-13 (D-197): consent beyond messages.
 *
 * - Loyalty: with `loyalty.consentRequired`, a customer earns points only after a recorded
 *   "yes" to the loyalty purpose (the counter's enrolment tick, the app, or staff).
 * - Withdrawal is as easy as giving: the customer's own app or online account, or an SMS keyword
 *   to the shop's number (`consentKeywordOf`).
 * - Guardian consent: for a customer under `sms.guardianAge` (18 by default; never lower), a
 *   "yes" to anything but fulfilment counts only when a parent or guardian gave it, with their
 *   name, mobile and relationship recorded. Withdrawals always count, whoever makes them.
 */
import { z } from "zod";
import type { ConsentAction, ConsentPurpose } from "./crm";
import { CONSENT_ACTIONS, CONSENT_PURPOSES } from "./crm";
import { bdMobileSchema, idSchema, textSchema } from "./common";
import { MESSAGE_CHANNELS } from "./integrations";

export const GUARDIAN_RELATIONSHIPS = ["mother", "father", "legal_guardian", "other"] as const;
export type GuardianRelationship = (typeof GUARDIAN_RELATIONSHIPS)[number];
export const GUARDIAN_RELATIONSHIP_LABELS: Readonly<Record<GuardianRelationship, string>> = {
  mother: "Mother",
  father: "Father",
  legal_guardian: "Legal guardian",
  other: "Other guardian",
};

const MAX_GUARDIAN_NAME = 120;

export const guardianSchema = z.strictObject({
  name: textSchema(MAX_GUARDIAN_NAME),
  phone: bdMobileSchema,
  relationship: z.enum(GUARDIAN_RELATIONSHIPS),
});
export type Guardian = z.output<typeof guardianSchema>;

/** Whole years between a `YYYY-MM-DD` birth date and `today` (a 29 Feb birthday turns on 1 Mar). */
export function ageOn(birthDate: string, today: string): number {
  const [by = 0, bm = 0, bd = 0] = birthDate.split("-").map(Number);
  const [ty = 0, tm = 0, td = 0] = today.split("-").map(Number);
  const hadBirthday = tm > bm || (tm === bm && td >= bd);
  return ty - by - (hadBirthday ? 0 : 1);
}

/** Whether a customer with this birth date is under the guardian age today. Unknown = adult. */
export function isMinorOn(birthDate: string | null, today: string, guardianAge: number): boolean {
  return birthDate !== null && ageOn(birthDate, today) < guardianAge;
}

/**
 * The consent records that count for a customer: for a minor, a "yes" to anything but fulfilment
 * counts only when a guardian gave it.
 */
export function effectiveConsentEvents<
  E extends {
    readonly purpose: ConsentPurpose;
    readonly action: ConsentAction;
    readonly guardianName?: string | null;
  },
>(events: readonly E[], minor: boolean): E[] {
  if (!minor) return [...events];
  return events.filter(
    (event) =>
      event.action === "withdraw" ||
      event.purpose === "fulfilment" ||
      (event.guardianName !== null && event.guardianName !== undefined),
  );
}

export interface ConsentKeyword {
  readonly action: ConsentAction;
  readonly purposes: readonly ConsentPurpose[];
  /** True: every channel; false: the channel the keyword came in on. */
  readonly everyChannel: boolean;
}

/**
 * Keywords: STOP, UNSUBSCRIBE, NO or বন্ধ withdraw marketing on every channel; STOP ALL or বন্ধ সব
 * also withdraw profiling and loyalty; START, SUBSCRIBE or চালু give marketing on that channel.
 */
const KEYWORDS: Readonly<Record<string, ConsentKeyword>> = {
  STOP: { action: "withdraw", purposes: ["marketing"], everyChannel: true },
  UNSUBSCRIBE: { action: "withdraw", purposes: ["marketing"], everyChannel: true },
  NO: { action: "withdraw", purposes: ["marketing"], everyChannel: true },
  বন্ধ: { action: "withdraw", purposes: ["marketing"], everyChannel: true },
  "STOP ALL": {
    action: "withdraw",
    purposes: ["marketing", "profiling", "loyalty"],
    everyChannel: true,
  },
  "বন্ধ সব": {
    action: "withdraw",
    purposes: ["marketing", "profiling", "loyalty"],
    everyChannel: true,
  },
  START: { action: "grant", purposes: ["marketing"], everyChannel: false },
  SUBSCRIBE: { action: "grant", purposes: ["marketing"], everyChannel: false },
  চালু: { action: "grant", purposes: ["marketing"], everyChannel: false },
};

/**
 * The consent change a reply asks for, or null. Case, spaces and trailing punctuation are ignored.
 * The pattern collapses runs of white space: "stop   all" → "stop all".
 * https://regex101.com/?regex=%5Cs%2B&testString=stop%20%20%20all
 * The second removes trailing dots and exclamation marks: "STOP!" → "STOP".
 * https://regex101.com/?regex=%5B.!%5D%2B%24&testString=STOP!
 */
export function consentKeywordOf(text: string): ConsentKeyword | null {
  const word = text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!]+$/, "")
    .toUpperCase();
  return KEYWORDS[word] ?? null;
}

/** The signed-in customer's own consent change (app or online account). */
export const ownConsentBodySchema = z.strictObject({
  id: idSchema,
  purpose: z.enum(CONSENT_PURPOSES),
  /** Null: every channel. */
  channel: z.enum(MESSAGE_CHANNELS).nullable().default(null),
  action: z.enum(CONSENT_ACTIONS),
  source: z.enum(["app", "online"]).default("online"),
});

/**
 * CUS-07 / CUS-13 (D-201): a cashier enrols an existing customer in the loyalty programme at the
 * counter (`customer.loyalty_enrol`). A minor needs the guardian.
 */
export const loyaltyEnrolmentBodySchema = z.strictObject({
  id: idSchema,
  guardian: guardianSchema.nullable().default(null),
});

/** An inbound SMS from the gateway (the shop's number), checked with `SMS_INBOUND_SECRET`. */
export const inboundSmsBodySchema = z.object({
  /** The gateway's message id: a resend is handled once. */
  id: z.string().trim().min(1).max(100),
  from: z.string().trim().min(1).max(20),
  text: z.string().max(1000),
});

export interface InboundSmsResultDto {
  /** `consent` when a keyword changed a consent, else why nothing changed. */
  readonly outcome: "consent" | "duplicate" | "no_keyword" | "unknown_number" | "guardian_required";
  readonly consents: number;
}
