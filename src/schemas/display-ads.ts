/**
 * CFD-09 (D-196): the customer display's idle ad playlist and its proof-of-play log.
 *
 * - A playlist is an ordered list of images (uploaded with purpose `display_image`), each shown for
 *   a number of seconds.
 * - Its schedules say where and when it plays: one branch or every branch, ISO weekdays and
 *   time-of-day windows in Asia/Dhaka (the same shape as a promotion's happy hours), an optional
 *   date range, and a priority. The counter downloads every playlist that can play at its branch
 *   and picks the live one itself (`activeDisplayPlaylist`), so the display keeps playing offline.
 * - Every time an image is shown the counter records a play; plays are append-only and idempotent
 *   by id, and the report counts them by image, branch or day for the brand that paid for the ad.
 */
import { z } from "zod";
import { businessDateOf } from "../dates";
import { isScheduleOpen } from "../pricing/schedule";
import {
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  ifUnmodifiedSinceSchema,
  instantSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  textSchema,
} from "./common";
import type { FileRefDto } from "./org";
import { promotionScheduleSchema, type PromotionSchedule } from "./promotions";
import type { BranchRefDto, UserRefDto } from "./purchasing";

const MAX_NAME = 120;
const MAX_TITLE = 120;
const MAX_ITEMS = 100;
const MAX_SCHEDULES = 50;
const MIN_SECONDS = 3;
const MAX_SECONDS = 300;
const MAX_PRIORITY = 100;
const MAX_PLAYS = 200;
/** One image is never shown longer than an hour in one play. */
const MAX_PLAYED_MS = 3_600_000;

export const displayPlaylistItemSchema = z.strictObject({
  /** Chosen by the back office; plays name it. */
  id: idSchema,
  fileId: idSchema,
  durationSeconds: z.int().min(MIN_SECONDS).max(MAX_SECONDS),
  title: nullableTextSchema(MAX_TITLE).default(null),
});

export const displayPlaylistScheduleSchema = promotionScheduleSchema
  .extend({
    /** Null: every branch. */
    branchId: idSchema.nullable().default(null),
    startsOn: businessDateSchema.nullable().default(null),
    endsOn: businessDateSchema.nullable().default(null),
    /** The highest priority wins when two schedules are open together. */
    priority: z.int().min(0).max(MAX_PRIORITY).default(0),
  })
  .refine((s) => s.startsOn === null || s.endsOn === null || s.startsOn <= s.endsOn, {
    error: "The schedule must end on or after the day it starts",
    path: ["endsOn"],
  });
export type DisplayPlaylistSchedule = z.output<typeof displayPlaylistScheduleSchema>;

function uniqueIds(items: readonly { readonly id: string }[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length;
}

const itemsSchema = z
  .array(displayPlaylistItemSchema)
  .min(1)
  .max(MAX_ITEMS)
  .refine(uniqueIds, { error: "Two images have the same id" });

const schedulesSchema = z.array(displayPlaylistScheduleSchema).max(MAX_SCHEDULES);

export const createDisplayPlaylistBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(MAX_NAME),
  isActive: z.boolean().default(true),
  items: itemsSchema,
  /** None: the playlist is saved but plays nowhere yet. */
  schedules: schedulesSchema.default([]),
});

export const updateDisplayPlaylistBodySchema = z
  .strictObject({
    name: textSchema(MAX_NAME).optional(),
    isActive: z.boolean().optional(),
    /** Replaces every image; an image whose id stays keeps its plays. */
    items: itemsSchema.optional(),
    schedules: schedulesSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Change at least one field",
  });

export const displayPlaylistListQuerySchema = listQuerySchema({
  sort: ["name", "createdAt"],
  defaultSort: "name",
  filters: {
    branchId: idSchema.optional(),
    isActive: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => (value === undefined ? undefined : value === "true")),
  },
});

export interface DisplayPlaylistItemDto {
  readonly id: string;
  readonly file: FileRefDto;
  readonly durationSeconds: number;
  readonly title: string | null;
}

export interface DisplayPlaylistScheduleDto extends PromotionSchedule {
  readonly branch: BranchRefDto | null;
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly priority: number;
}

export interface DisplayPlaylistDto {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly items: readonly DisplayPlaylistItemDto[];
  readonly schedules: readonly DisplayPlaylistScheduleDto[];
  /** Seconds one round of the playlist takes. */
  readonly loopSeconds: number;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** What a counter downloads: the playlists that can play at its branch, with their schedules. */
export interface DisplayScheduleDto {
  readonly branchId: string;
  readonly generatedAt: string;
  readonly playlists: readonly DisplayPlaylistDto[];
  /** The playlist live now (as the server sees it), or null for the idle images (CFD-02). */
  readonly activePlaylistId: string | null;
}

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

export const displayPlaySchema = z.strictObject({
  /** Chosen by the counter, so an upload sent twice is counted once. */
  id: idSchema,
  playlistId: idSchema,
  itemId: idSchema,
  startedAt: instantSchema,
  playedMs: z.int().min(0).max(MAX_PLAYED_MS),
  /** Shown for its whole duration (not cut short by a sale starting). */
  completed: z.boolean(),
});

export const recordDisplayPlaysBodySchema = z.strictObject({
  plays: z
    .array(displayPlaySchema)
    .min(1)
    .max(MAX_PLAYS)
    .refine(uniqueIds, { error: "Two plays have the same id" }),
});

export interface RecordDisplayPlaysResultDto {
  /** Plays written now. */
  readonly recorded: number;
  /** Plays already on file (sent before). */
  readonly duplicates: number;
}

export const DISPLAY_PLAY_GROUPS = ["item", "branch", "day"] as const;
export type DisplayPlayGroup = (typeof DISPLAY_PLAY_GROUPS)[number];

export const displayPlayReportQuerySchema = z
  .strictObject({
    ...dateRangeQueryShape,
    branchId: idSchema.optional(),
    playlistId: idSchema.optional(),
    groupBy: z.enum(DISPLAY_PLAY_GROUPS).default("item"),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface DisplayPlayReportRowDto {
  /** The image id, branch id or business date, by `groupBy`. */
  readonly key: string;
  /** The image's title (or the playlist's name), the branch's name, or the date. */
  readonly label: string;
  readonly playlist: { readonly id: string; readonly name: string } | null;
  readonly plays: number;
  readonly completedPlays: number;
  readonly playedSeconds: number;
  readonly firstPlayedAt: string;
  readonly lastPlayedAt: string;
}

export interface DisplayPlayReportDto {
  readonly from: string;
  readonly to: string;
  readonly groupBy: DisplayPlayGroup;
  readonly rows: readonly DisplayPlayReportRowDto[];
  readonly totals: {
    readonly plays: number;
    readonly completedPlays: number;
    readonly playedSeconds: number;
  };
}
