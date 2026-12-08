/**
 * ONL-29 (D-210): masked calling. Riders (and pickers asking about a substitute) never see the
 * customer's number: they ask the API to call, the voice provider rings them first and bridges
 * the call to the customer, showing the shop's virtual number on both phones. A customer who
 * calls the virtual number back is put through to the rider of their order while it is out.
 * Only the call's facts are kept (who asked, for which order, how long), never the numbers.
 */
import { z } from "zod";
import { idSchema } from "./common";

export const MASKED_CALL_DIRECTIONS = ["to_customer", "from_customer"] as const;
export type MaskedCallDirection = (typeof MASKED_CALL_DIRECTIONS)[number];
export const MASKED_CALL_DIRECTION_LABELS: Readonly<Record<MaskedCallDirection, string>> = {
  to_customer: "Called the customer",
  from_customer: "The customer called",
};

export const MASKED_CALL_STATUSES = [
  "requested",
  "ringing",
  "connected",
  "completed",
  "no_answer",
  "busy",
  "failed",
] as const;
export type MaskedCallStatus = (typeof MASKED_CALL_STATUSES)[number];
export const MASKED_CALL_STATUS_LABELS: Readonly<Record<MaskedCallStatus, string>> = {
  requested: "Requested",
  ringing: "Ringing",
  connected: "Connected",
  completed: "Completed",
  no_answer: "No answer",
  busy: "Busy",
  failed: "Failed",
};
/** Statuses after which nothing more happens to a call. */
export const MASKED_CALL_FINAL_STATUSES: readonly MaskedCallStatus[] = [
  "completed",
  "no_answer",
  "busy",
  "failed",
];

/** Calls one person may start for one order in an hour. */
export const MASKED_CALLS_PER_HOUR = 6;
const MAX_CALL_SECONDS = 7_200;
const REFERENCE_MAX = 100;
const PHONE_MAX = 20;

export const startMaskedCallBodySchema = z.strictObject({
  /** The call's id: also the idempotency key. */
  id: idSchema,
});

/** Signed calls from the voice provider (`POST /api/v1/webhooks/voice`). */
export const voiceWebhookBodySchema = z.discriminatedUnion("event", [
  /** A call we asked for, or one put through, changed state. */
  z.object({
    event: z.literal("status"),
    /** Our call id, sent with the request. */
    reference: z.string().min(1).max(REFERENCE_MAX),
    status: z.enum(MASKED_CALL_STATUSES),
    durationSeconds: z.int().min(0).max(MAX_CALL_SECONDS).optional(),
    providerRef: z.string().max(REFERENCE_MAX).optional(),
  }),
  /** Someone rang the virtual number: whom should they be put through to? */
  z.object({
    event: z.literal("inbound"),
    from: z.string().min(1).max(PHONE_MAX),
    to: z.string().min(1).max(PHONE_MAX),
    providerRef: z.string().max(REFERENCE_MAX).optional(),
  }),
]);
export type VoiceWebhookBody = z.infer<typeof voiceWebhookBodySchema>;

export interface MaskedCallDto {
  readonly id: string;
  readonly orderId: string;
  readonly direction: MaskedCallDirection;
  readonly status: MaskedCallStatus;
  readonly caller: { readonly id: string; readonly name: string } | null;
  /** The shop's number both phones show. */
  readonly virtualNumber: string | null;
  readonly durationSeconds: number | null;
  readonly failureReason: string | null;
  readonly requestedAt: string;
  readonly endedAt: string | null;
}

/** What the provider is told to do with an inbound call. */
export interface VoiceInboundAnswerDto {
  /** The number to put the caller through to; null when there is no one (play the message). */
  readonly connectTo: string | null;
  readonly reference: string | null;
  readonly maxSeconds: number;
  /** Spoken when nobody is put through. */
  readonly message: string | null;
}
