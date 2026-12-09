/**
 * NTF-06 (D-212): promotional messages go out only inside the send window (Asia/Dhaka, default
 * 9 am to 8 pm), at most one a customer a day, and never to a number on the do-not-call list.
 * The window and the daily limit cover every channel (the stricter reading); the list covers
 * every channel that uses the phone number (SMS and WhatsApp).
 */
import { z } from "zod";
import { bdPhoneSchema, idSchema, listQuerySchema, textSchema } from "./common";
import { timeOfDaySchema } from "./promotions";
import { DO_NOT_CALL_IMPORT_MAX, DO_NOT_CALL_SOURCES } from "../constants/send-window";
export {
  DEFAULT_PROMO_SEND_WINDOW,
  DO_NOT_CALL_IMPORT_MAX,
  DO_NOT_CALL_SOURCES,
  DO_NOT_CALL_SOURCE_LABELS,
  PROMO_MESSAGES_PER_DAY,
  dhakaMinuteOf,
  isInSendWindow,
  minutesOfDay,
  nextSendWindowStart,
} from "../constants/send-window";

export const sendWindowSchema = z
  /** `to` may be "24:00": open until midnight. */
  .strictObject({ from: timeOfDaySchema, to: z.union([timeOfDaySchema, z.literal("24:00")]) })
  .refine((window) => window.from < window.to, {
    error: "The window must end after it starts, on the same day",
    path: ["to"],
  });
export type SendWindow = z.output<typeof sendWindowSchema>;
export type DoNotCallSource = (typeof DO_NOT_CALL_SOURCES)[number];

const REASON_MAX = 300;
/** As typed or pasted, before it is read as a mobile number. */
const PHONE_INPUT_MAX = 20;

export const addDoNotCallBodySchema = z.strictObject({
  /** The entry's id: also the idempotency key. */
  id: idSchema,
  phone: bdPhoneSchema,
  source: z.enum(DO_NOT_CALL_SOURCES).default("staff"),
  reason: textSchema(REASON_MAX).nullable().default(null),
});
export type AddDoNotCallBody = z.input<typeof addDoNotCallBodySchema>;

export const importDoNotCallBodySchema = z.strictObject({
  phones: z.array(z.string().trim().min(1).max(PHONE_INPUT_MAX)).min(1).max(DO_NOT_CALL_IMPORT_MAX),
  source: z.enum(DO_NOT_CALL_SOURCES).default("registry"),
  reason: textSchema(REASON_MAX).nullable().default(null),
});
export type ImportDoNotCallBody = z.input<typeof importDoNotCallBodySchema>;

export const removeDoNotCallBodySchema = z.strictObject({ reason: textSchema(REASON_MAX) });

export const doNotCallListQuerySchema = listQuerySchema({
  sort: ["addedAt", "phone"],
  defaultSort: "-addedAt",
  filters: {
    source: z.enum(DO_NOT_CALL_SOURCES).optional(),
    /** Removed entries are kept for the record; listed only when asked. */
    status: z.enum(["active", "removed", "all"]).default("active"),
  },
});

export interface DoNotCallEntryDto {
  readonly id: string;
  /** Masked unless the caller manages the list. */
  readonly phone: string;
  readonly source: DoNotCallSource;
  readonly reason: string | null;
  readonly addedAt: string;
  readonly addedBy: { readonly id: string; readonly name: string } | null;
  readonly removedAt: string | null;
  readonly removedBy: { readonly id: string; readonly name: string } | null;
  readonly removeReason: string | null;
}

export interface DoNotCallImportResultDto {
  readonly added: number;
  /** Already on the list. */
  readonly alreadyListed: number;
  /** Not Bangladeshi mobile numbers, with their position in the list (1-based). */
  readonly invalid: readonly { readonly line: number; readonly value: string }[];
}
