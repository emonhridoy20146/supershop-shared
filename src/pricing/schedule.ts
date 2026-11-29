/** Promotion validity windows and happy hours, in Asia/Dhaka (UTC+06:00 all year, see dates.ts). */
import type { PromotionSchedule } from "../schemas/promotions";

const OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MINUTES = 24 * 60;

function minutesOf(time: string): number {
  const [hours = "0", minutes = "0"] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}

/** ISO weekday (1 = Monday … 7 = Sunday) and minute of the day in Asia/Dhaka. */
export function dhakaClock(atMs: number): { weekday: number; minute: number } {
  const local = new Date(atMs + OFFSET_MS);
  const day = local.getUTCDay();
  return {
    weekday: day === 0 ? 7 : day,
    minute: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

/** Whether a weekly schedule is open at an instant. No schedule = always open. */
export function isScheduleOpen(schedule: PromotionSchedule | null | undefined, atMs: number) {
  if (!schedule) return true;
  const { weekday, minute } = dhakaClock(atMs);
  const days = new Set(schedule.daysOfWeek);
  if (schedule.windows.length === 0) return days.has(weekday);
  const previousDay = weekday === 1 ? 7 : weekday - 1;
  return schedule.windows.some((window) => {
    const from = minutesOf(window.from);
    const to = minutesOf(window.to);
    if (from < to) return days.has(weekday) && minute >= from && minute < to;
    // Runs past midnight: the evening part on a listed day, the early part on the day after one.
    return (
      (days.has(weekday) && minute >= from) || (days.has(previousDay) && minute < to % DAY_MINUTES)
    );
  });
}

/** `startsAt ≤ at < endsAt` and the schedule is open. */
export function isPromotionLive(
  promotion: {
    readonly startsAt: string;
    readonly endsAt: string | null;
    readonly schedule?: PromotionSchedule | null;
  },
  atMs: number,
): boolean {
  if (atMs < Date.parse(promotion.startsAt)) return false;
  if (promotion.endsAt !== null && atMs >= Date.parse(promotion.endsAt)) return false;
  return isScheduleOpen(promotion.schedule, atMs);
}
