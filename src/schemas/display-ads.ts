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
import {
  DISPLAY_PLAY_GROUPS,
  DISPLAY_SURFACES,
  SIGNAGE_ORIENTATIONS,
} from "../constants/display-ads";
export {
  DISPLAY_PLAY_GROUPS,
  DISPLAY_SURFACES,
  DISPLAY_SURFACE_LABELS,
  SIGNAGE_ORIENTATIONS,
  activeDisplayPlaylist,
} from "../constants/display-ads";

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
export type DisplaySurface = (typeof DISPLAY_SURFACES)[number];
const surfacesSchema = z
  .array(z.enum(DISPLAY_SURFACES))
  .min(1)
  .max(DISPLAY_SURFACES.length)
  .refine((surfaces) => new Set(surfaces).size === surfaces.length, {
    error: "List each surface once",
  });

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
  surfaces: surfacesSchema.default(["customer_display"]),
  items: itemsSchema,
  /** None: the playlist is saved but plays nowhere yet. */
  schedules: schedulesSchema.default([]),
});

export const updateDisplayPlaylistBodySchema = z
  .strictObject({
    name: textSchema(MAX_NAME).optional(),
    isActive: z.boolean().optional(),
    surfaces: surfacesSchema.optional(),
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
    surface: z.enum(DISPLAY_SURFACES).optional(),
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
  readonly surfaces: readonly DisplaySurface[];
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
export type DisplayPlayGroup = (typeof DISPLAY_PLAY_GROUPS)[number];

export const displayPlayReportQuerySchema = z
  .strictObject({
    ...dateRangeQueryShape,
    branchId: idSchema.optional(),
    playlistId: idSchema.optional(),
    /** Plays of the counters' customer displays or of the in-store screens only. */
    surface: z.enum(DISPLAY_SURFACES).optional(),
    screenId: idSchema.optional(),
    groupBy: z.enum(DISPLAY_PLAY_GROUPS).default("item"),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface DisplayPlayReportRowDto {
  /**
   * The image id, branch id, business date or screen id, by `groupBy` (`customer_display` for the
   * counters' plays when grouped by screen).
   */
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
export type SignageOrientation = (typeof SIGNAGE_ORIENTATIONS)[number];
const MAX_LOCATION = 120;

/**
 * A screen on the shop floor. The player on it uses an API key scoped `signage.play` to fetch its
 * schedule (`GET /signage-screens/:id/schedule`) and send proof of play
 * (`POST /signage-screens/:id/plays`, the counter's play shape).
 */
export const createSignageScreenBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  name: textSchema(MAX_NAME),
  /** Where it hangs: "Entrance", "Rice aisle end cap". */
  location: nullableTextSchema(MAX_LOCATION).default(null),
  orientation: z.enum(SIGNAGE_ORIENTATIONS).default("landscape"),
  isActive: z.boolean().default(true),
});

export const updateSignageScreenBodySchema = z
  .strictObject({
    name: textSchema(MAX_NAME).optional(),
    location: nullableTextSchema(MAX_LOCATION).optional(),
    orientation: z.enum(SIGNAGE_ORIENTATIONS).optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Change at least one field",
  });

export const signageScreenListQuerySchema = listQuerySchema({
  sort: ["name", "lastSeenAt"],
  defaultSort: "name",
  filters: {
    branchId: idSchema.optional(),
    isActive: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => (value === undefined ? undefined : value === "true")),
  },
});

export interface SignageScreenDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly name: string;
  readonly location: string | null;
  readonly orientation: SignageOrientation;
  readonly isActive: boolean;
  /** The last time its player fetched the schedule. */
  readonly lastSeenAt: string | null;
  readonly lastPlayAt: string | null;
  /** Active and not seen for longer than `display.screenSilentMinutes`. */
  readonly silent: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}
