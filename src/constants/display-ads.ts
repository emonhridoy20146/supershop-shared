/**
 * Zod-free constants of `schemas/display-ads.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/display-ads.ts` re-exports them.
 */
import { businessDateOf } from "../dates";
import { isScheduleOpen } from "../pricing/schedule";
import type { DisplaySurface } from "../schemas/display-ads";

/**
 * Where a playlist plays (7.E20, D-223): the customer display at the counter (CFD-09) and the
 * in-store screens on the shop floor. A playlist may play on both.
 */
export const DISPLAY_SURFACES = ["customer_display", "in_store_screen"] as const;

export const DISPLAY_SURFACE_LABELS: Readonly<Record<DisplaySurface, string>> = {
  customer_display: "Customer displays",
  in_store_screen: "In-store screens",
};

/**
 * The playlist that plays at a branch at an instant: of the active playlists with a schedule open
 * then (weekday and window, and the date within its range), the highest priority wins; at equal
 * priority a schedule for the branch beats one for every branch, then the name decides. Null: no
 * playlist, the display shows its idle images.
 */
export function activeDisplayPlaylist<
  P extends {
    readonly id: string;
    readonly name: string;
    readonly isActive: boolean;
    readonly schedules: readonly {
      readonly branchId?: string | null;
      readonly branch?: { readonly id: string } | null;
      readonly daysOfWeek: readonly number[];
      readonly windows: readonly { readonly from: string; readonly to: string }[];
      readonly startsOn: string | null;
      readonly endsOn: string | null;
      readonly priority: number;
    }[];
  },
>(playlists: readonly P[], branchId: string, atMs: number): P | null {
  const today = businessDateOf(new Date(atMs));
  const candidates = playlists.flatMap((playlist) => {
    if (!playlist.isActive) return [];
    const ranks = playlist.schedules.flatMap((schedule) => {
      const scheduleBranch = schedule.branchId ?? schedule.branch?.id ?? null;
      if (scheduleBranch !== null && scheduleBranch !== branchId) return [];
      if (schedule.startsOn !== null && today < schedule.startsOn) return [];
      if (schedule.endsOn !== null && today > schedule.endsOn) return [];
      const weekly = { daysOfWeek: [...schedule.daysOfWeek], windows: [...schedule.windows] };
      if (!isScheduleOpen(weekly, atMs)) return [];
      return [{ priority: schedule.priority, ownBranch: scheduleBranch === null ? 0 : 1 }];
    });
    const best = ranks.reduce<{ priority: number; ownBranch: number } | null>(
      (top, rank) => (top === null || compareRanks(rank, top) > 0 ? rank : top),
      null,
    );
    return best === null ? [] : [{ playlist, ...best }];
  });
  const winner = candidates.reduce<(typeof candidates)[number] | null>((top, candidate) => {
    if (top === null) return candidate;
    const byRank = compareRanks(candidate, top);
    if (byRank !== 0) return byRank > 0 ? candidate : top;
    return candidate.playlist.name.localeCompare(top.playlist.name) < 0 ? candidate : top;
  }, null);
  return winner?.playlist ?? null;
}

function compareRanks(
  a: { readonly priority: number; readonly ownBranch: number },
  b: { readonly priority: number; readonly ownBranch: number },
): number {
  return a.priority === b.priority ? a.ownBranch - b.ownBranch : a.priority - b.priority;
}

export const DISPLAY_PLAY_GROUPS = ["item", "branch", "day", "screen"] as const;

// In-store screens (7.E20 part 1, D-223) -------------------------------------------------------

export const SIGNAGE_ORIENTATIONS = ["landscape", "portrait"] as const;
