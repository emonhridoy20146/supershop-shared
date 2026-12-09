/**
 * Zod-free constants of `schemas/supplier-collaboration.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/supplier-collaboration.ts` re-exports them.
 */
import { minutesOf } from "./hr";
import type { DockConfig, DockSlot } from "../schemas/supplier-collaboration";

export const DOCK_APPOINTMENT_STATUSES = [
  "booked",
  "arrived",
  "completed",
  "no_show",
  "cancelled",
] as const;

function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** The weekday (0 = Sunday) of a date. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** The day's slots and how many docks each still has free. */
export function dockSlots(
  config: DockConfig,
  date: string,
  bookings: readonly { readonly startTime: string; readonly endTime: string }[],
): DockSlot[] {
  if (!config.enabled || config.closedWeekdays.includes(weekdayOf(date))) return [];
  const slots: DockSlot[] = [];
  for (
    let start = minutesOf(config.opensAt);
    start + config.slotMinutes <= minutesOf(config.closesAt);
    start += config.slotMinutes
  ) {
    const end = start + config.slotMinutes;
    const booked = bookings.filter(
      (booking) => minutesOf(booking.startTime) < end && minutesOf(booking.endTime) > start,
    ).length;
    slots.push({
      startTime: clock(start),
      endTime: clock(end),
      capacity: config.docks,
      booked,
      free: Math.max(0, config.docks - booked),
    });
  }
  return slots;
}

// SUP-13: new-product proposals ---------------------------------------------------------------

export const PRODUCT_PROPOSAL_STATUSES = [
  "submitted",
  "approved",
  "rejected",
  "withdrawn",
] as const;
