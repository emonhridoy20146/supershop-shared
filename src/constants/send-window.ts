/**
 * Zod-free constants of `schemas/send-window.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/send-window.ts` re-exports them.
 */
import type { DoNotCallSource, SendWindow } from "../schemas/send-window";

/** The requirement allows one promotional message a customer a day; not a setting. */
export const PROMO_MESSAGES_PER_DAY = 1;

const MINUTES_PER_HOUR = 60;

const MINUTES_PER_DAY = 1440;

const MS_PER_MINUTE = 60_000;

/** Asia/Dhaka is UTC+06:00 all year (`BUSINESS_UTC_OFFSET`, "+06:00"). */
const DHAKA_OFFSET_MINUTES = 360;

export const DEFAULT_PROMO_SEND_WINDOW: SendWindow = { from: "09:00", to: "20:00" };

/** Minutes since midnight of an `HH:MM` time. */
export function minutesOfDay(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
}

/** Minutes since midnight in Asia/Dhaka at an instant. */
export function dhakaMinuteOf(instant: Date): number {
  const utc = instant.getUTCHours() * MINUTES_PER_HOUR + instant.getUTCMinutes();
  return (utc + DHAKA_OFFSET_MINUTES) % MINUTES_PER_DAY;
}

/** From the window's opening (inclusive) to its close (exclusive). */
export function isInSendWindow(instant: Date, window: SendWindow): boolean {
  const minute = dhakaMinuteOf(instant);
  return minute >= minutesOfDay(window.from) && minute < minutesOfDay(window.to);
}

/** `instant` itself inside the window, else when the window next opens (to the minute). */
export function nextSendWindowStart(instant: Date, window: SendWindow): Date {
  if (isInSendWindow(instant, window)) return instant;
  const minute = dhakaMinuteOf(instant);
  const opens = minutesOfDay(window.from);
  const wait = minute < opens ? opens - minute : MINUTES_PER_DAY - minute + opens;
  const startOfMinute = instant.getTime() - (instant.getTime() % MS_PER_MINUTE);
  return new Date(startOfMinute + wait * MS_PER_MINUTE);
}

/** Who put a number on the list. */
export const DO_NOT_CALL_SOURCES = ["customer", "staff", "registry"] as const;

export const DO_NOT_CALL_SOURCE_LABELS: Readonly<Record<DoNotCallSource, string>> = {
  customer: "The customer asked",
  staff: "Added by staff",
  registry: "National do-not-call registry",
};

/** Numbers one import may carry. */
export const DO_NOT_CALL_IMPORT_MAX = 5000;
