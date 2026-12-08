/**
 * Shelf cameras (task 7.E17, INT-17, D-218), a single-store pilot. A camera watches one planogram
 * fixture (CAT-17). Its vendor's system sends what each slot shows — the product (barcode or
 * SKU), facings, whether a shelf label is there and the price it reads — and the platform
 * compares each slot with the planogram, the till's price and stock: gaps (out of shelf),
 * low facings, misplaced or unknown items, missing labels and label prices that differ from the
 * till. Findings stay open until a staff member fixes or dismisses them, or a later picture
 * shows the slot right; new findings become a task for the floor team. The pilot report gives
 * on-shelf availability and how fast findings were fixed, to judge the pilot.
 */
import { z } from "zod";
import { divRoundHalfUp } from "../money";
import {
  businessDateSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  instantSchema,
  isOrderedDateRange,
  listQuerySchema,
  ORDERED_RANGE_ERROR,
  textSchema,
} from "./common";

export const SHELF_FINDING_KINDS = [
  "gap",
  "low_facings",
  "misplaced",
  "unknown_item",
  "label_missing",
  "price_mismatch",
] as const;
export type ShelfFindingKind = (typeof SHELF_FINDING_KINDS)[number];

export const SHELF_FINDING_KIND_LABELS: Readonly<Record<ShelfFindingKind, string>> = {
  gap: "Empty slot",
  low_facings: "Fewer facings than planned",
  misplaced: "Wrong item in the slot",
  unknown_item: "Item not in the catalog",
  label_missing: "No shelf label",
  price_mismatch: "Label price differs from the till",
};

/** `cleared`: a later picture showed the slot right. */
export const SHELF_FINDING_STATUSES = ["open", "fixed", "cleared", "dismissed"] as const;
export type ShelfFindingStatus = (typeof SHELF_FINDING_STATUSES)[number];

export const SHELF_FINDING_STATUS_LABELS: Readonly<Record<ShelfFindingStatus, string>> = {
  open: "Open",
  fixed: "Fixed",
  cleared: "Cleared by a later picture",
  dismissed: "Dismissed",
};

const MAX_NAME = 80;
const MAX_VENDOR = 60;
const MAX_NOTE = 300;
const MAX_IMAGE_REF = 500;
const MAX_BAYS = 50;
const MAX_SLOT_NUMBER = 999;
const MAX_FACINGS = 99;
const MAX_BP = 10_000;
export const MAX_CAPTURE_SLOTS = 1000;
const MAX_BARCODE = 64;
const MAX_SKU = 64;

/**
 * The camera's short code within the branch: capitals, digits and dashes.
 * Matches "CAM-01"; rejects "cam 1". https://regex101.com/?regex=%5E%5BA-Z0-9-%5D%7B1%2C12%7D%24&testString=CAM-01%0Acam%201
 */
const CAMERA_CODE_PATTERN = /^[A-Z0-9-]{1,12}$/;

const cameraCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(CAMERA_CODE_PATTERN, { error: "Use 1 to 12 capitals, digits or dashes" });

const baysSchema = z
  .array(z.int().min(1).max(MAX_SLOT_NUMBER))
  .max(MAX_BAYS)
  .refine((bays) => new Set(bays).size === bays.length, "List each bay once");

export const createShelfCameraBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  code: cameraCodeSchema,
  name: textSchema(MAX_NAME),
  /** The camera system's maker (free text: the pilot may use any vendor). */
  vendor: textSchema(MAX_VENDOR),
  /** The planogram fixture the camera watches. */
  fixtureId: idSchema,
  /** Bays of the fixture in view; empty = the whole fixture. */
  bays: baysSchema.default([]),
  note: textSchema(MAX_NOTE).nullable().default(null),
});
export type CreateShelfCameraBody = z.output<typeof createShelfCameraBodySchema>;

export const updateShelfCameraBodySchema = z
  .strictObject({
    code: cameraCodeSchema.optional(),
    name: textSchema(MAX_NAME).optional(),
    vendor: textSchema(MAX_VENDOR).optional(),
    fixtureId: idSchema.optional(),
    bays: baysSchema.optional(),
    note: textSchema(MAX_NOTE).nullable().optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"),
    "Change at least one field",
  );
export type UpdateShelfCameraBody = z.output<typeof updateShelfCameraBodySchema>;

export const shelfCameraListQuerySchema = listQuerySchema({
  sort: ["code", "name", "lastCaptureAt"],
  defaultSort: "code",
  filters: {
    branchId: idSchema.optional(),
    active: z.enum(["active", "inactive", "all"]).default("active"),
  },
});

export interface ShelfCameraDto {
  readonly id: string;
  readonly branchId: string;
  readonly code: string;
  readonly name: string;
  readonly vendor: string;
  readonly fixture: { readonly id: string; readonly code: string; readonly name: string };
  readonly bays: readonly number[];
  readonly note: string | null;
  readonly isActive: boolean;
  /** The camera's branch is the pilot store (`inventory.shelfCameraPilotBranchId`). */
  readonly inPilot: boolean;
  readonly lastCaptureAt: string | null;
  /** No picture for longer than `inventory.shelfCameraSilentHours`. */
  readonly silent: boolean;
  readonly openFindings: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

const slotNumberSchema = z.int().min(1).max(MAX_SLOT_NUMBER);

/** What the camera system read in one slot. */
export const shelfCaptureSlotSchema = z
  .strictObject({
    bay: slotNumberSchema,
    shelf: slotNumberSchema,
    position: slotNumberSchema,
    /** The product seen, by barcode or by SKU; both null = the slot looks empty. */
    barcode: z.string().trim().min(1).max(MAX_BARCODE).nullable().default(null),
    sku: z.string().trim().min(1).max(MAX_SKU).nullable().default(null),
    facings: z.int().min(0).max(MAX_FACINGS),
    labelSeen: z.boolean(),
    /** The price read from the shelf label; null when unreadable. */
    labelPricePaisa: z.int().min(0).nullable().default(null),
    /** How sure the camera is, basis points; null when it does not say. */
    confidenceBp: z.int().min(0).max(MAX_BP).nullable().default(null),
  })
  .refine((slot) => slot.facings === 0 || slot.barcode !== null || slot.sku !== null, {
    error: "A slot with facings needs the barcode or SKU seen",
    path: ["barcode"],
  });
export type ShelfCaptureSlot = z.output<typeof shelfCaptureSlotSchema>;

export const shelfCaptureBodySchema = z.strictObject({
  /** The capture's id (UUIDv7): sending it again changes nothing. */
  id: idSchema,
  capturedAt: instantSchema,
  /** The vendor's link or id of the picture (the picture stays with the vendor). */
  imageRef: textSchema(MAX_IMAGE_REF).nullable().default(null),
  slots: z
    .array(shelfCaptureSlotSchema)
    .min(1)
    .max(MAX_CAPTURE_SLOTS)
    .refine(
      (slots) =>
        new Set(slots.map((slot) => `${slot.bay}|${slot.shelf}|${slot.position}`)).size ===
        slots.length,
      "Report each slot once",
    ),
});
export type ShelfCaptureBody = z.output<typeof shelfCaptureBodySchema>;

export type ShelfFindingCounts = Readonly<Record<ShelfFindingKind, number>>;

export interface ShelfCaptureDto {
  readonly id: string;
  readonly cameraId: string;
  readonly branchId: string;
  readonly fixtureId: string;
  readonly capturedAt: string;
  readonly receivedAt: string;
  readonly imageRef: string | null;
  /** Planned slots in the camera's view. */
  readonly plannedSlots: number;
  /** Planned slots the capture reported with enough confidence. */
  readonly checkedSlots: number;
  /** Checked slots holding the planned item. */
  readonly onShelfSlots: number;
  /** On-shelf availability: on-shelf ÷ checked slots, basis points; null when none checked. */
  readonly osaBp: number | null;
  /** What the capture found (open or not). */
  readonly findings: ShelfFindingCounts;
  /** Findings this capture opened. */
  readonly newFindings: number;
  /** Open findings this capture showed fixed. */
  readonly clearedFindings: number;
  /** The floor task opened for the new findings, if any. */
  readonly taskId: string | null;
}

export const shelfCaptureListQuerySchema = listQuerySchema({
  sort: ["capturedAt"],
  defaultSort: "-capturedAt",
  filters: {
    branchId: idSchema.optional(),
    cameraId: idSchema.optional(),
  },
});

export interface ShelfItemRef {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
}

export interface ShelfFindingDto {
  readonly id: string;
  readonly branchId: string;
  readonly cameraId: string;
  readonly fixture: { readonly id: string; readonly code: string; readonly name: string };
  readonly bay: number;
  readonly shelf: number;
  readonly position: number;
  readonly kind: ShelfFindingKind;
  readonly status: ShelfFindingStatus;
  /** The planned item; null for an item in a slot the planogram leaves empty. */
  readonly expected: ShelfItemRef | null;
  readonly seen: ShelfItemRef | null;
  /** What the camera read when it matched no item. */
  readonly seenCode: string | null;
  readonly facingsExpected: number | null;
  readonly facingsSeen: number | null;
  readonly labelPricePaisa: number | null;
  /** What the till charges for the planned item (automatic promotions included). */
  readonly tillPricePaisa: number | null;
  /** Stock at the branch's sellable locations when found: >0 on an empty slot = refill. */
  readonly onHandMilli: number | null;
  readonly firstSeenAt: string;
  readonly lastSeenAt: string;
  readonly taskId: string | null;
  readonly resolvedAt: string | null;
  readonly resolvedBy: { readonly id: string; readonly name: string } | null;
  readonly note: string | null;
}

export const shelfFindingListQuerySchema = listQuerySchema({
  sort: ["firstSeenAt", "lastSeenAt", "position"],
  defaultSort: "-firstSeenAt",
  filters: {
    branchId: idSchema.optional(),
    cameraId: idSchema.optional(),
    kind: z.enum(SHELF_FINDING_KINDS).optional(),
    status: z.enum(SHELF_FINDING_STATUSES).default("open"),
  },
});

export const resolveShelfFindingBodySchema = z
  .strictObject({
    status: z.enum(["fixed", "dismissed"]),
    note: textSchema(MAX_NOTE).nullable().default(null),
  })
  .refine((body) => body.status !== "dismissed" || body.note !== null, {
    error: "Say why the finding is wrong",
    path: ["note"],
  });
export type ResolveShelfFindingBody = z.output<typeof resolveShelfFindingBodySchema>;

export const shelfCameraReportQuerySchema = z
  .strictObject({
    branchId: idSchema.optional(),
    from: businessDateSchema,
    to: businessDateSchema,
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface ShelfCameraReportDayDto {
  readonly date: string;
  readonly captures: number;
  readonly checkedSlots: number;
  readonly onShelfSlots: number;
  readonly osaBp: number | null;
  readonly findings: ShelfFindingCounts;
}

/** The pilot's scorecard over a period. */
export interface ShelfCameraReportDto {
  readonly branchId: string;
  readonly from: string;
  readonly to: string;
  readonly captures: number;
  readonly osaBp: number | null;
  readonly days: readonly ShelfCameraReportDayDto[];
  /** Findings first seen in the period, by kind and by where they stand now. */
  readonly findings: ShelfFindingCounts;
  readonly outcomes: Readonly<Record<ShelfFindingStatus, number>>;
  /** Median minutes from first seen to fixed or cleared; null when none closed. */
  readonly medianMinutesToFix: number | null;
  /** Label prices that differed from the till (each is a customer-facing price risk). */
  readonly priceMismatches: number;
}

/** No finding of each kind. */
export function emptyFindingCounts(): Record<ShelfFindingKind, number> {
  return Object.fromEntries(SHELF_FINDING_KINDS.map((kind) => [kind, 0])) as Record<
    ShelfFindingKind,
    number
  >;
}

/** On-shelf availability in basis points, half up; null when nothing was checked. */
export function osaBasisPoints(onShelf: number, checked: number): number | null {
  if (checked <= 0) return null;
  return Number(divRoundHalfUp(BigInt(onShelf * MAX_BP), BigInt(checked)));
}
