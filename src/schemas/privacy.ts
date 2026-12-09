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
import { GUARDIAN_RELATIONSHIPS } from "../constants/privacy";
export {
  GUARDIAN_RELATIONSHIPS,
  GUARDIAN_RELATIONSHIP_LABELS,
  ageOn,
  consentKeywordOf,
  effectiveConsentEvents,
  isMinorOn,
} from "../constants/privacy";
export type GuardianRelationship = (typeof GUARDIAN_RELATIONSHIPS)[number];

const MAX_GUARDIAN_NAME = 120;

export const guardianSchema = z.strictObject({
  name: textSchema(MAX_GUARDIAN_NAME),
  phone: bdMobileSchema,
  relationship: z.enum(GUARDIAN_RELATIONSHIPS),
});
export type Guardian = z.output<typeof guardianSchema>;

export interface ConsentKeyword {
  readonly action: ConsentAction;
  readonly purposes: readonly ConsentPurpose[];
  /** True: every channel; false: the channel the keyword came in on. */
  readonly everyChannel: boolean;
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
