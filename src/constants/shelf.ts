/**
 * Zod-free constants of `schemas/shelf.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/shelf.ts` re-exports them.
 */
import type { EslLabelStatus, FixtureKind, PlanogramSlotStatus } from "../schemas/shelf";

// ---------------------------------------------------------------------------- planogram

export const FIXTURE_KINDS = [
  "gondola",
  "wall_shelf",
  "endcap",
  "chiller",
  "freezer",
  "counter",
  "pegboard",
  "pallet",
  "dump_bin",
] as const;

export const FIXTURE_KIND_LABELS: Readonly<Record<FixtureKind, string>> = {
  gondola: "Gondola",
  wall_shelf: "Wall shelf",
  endcap: "End cap",
  chiller: "Chiller",
  freezer: "Freezer",
  counter: "Counter",
  pegboard: "Pegboard",
  pallet: "Pallet",
  dump_bin: "Dump bin",
};

export const MAX_FIXTURE_BAYS = 50;

export const MAX_FIXTURE_SHELVES = 20;

export const MAX_SHELF_POSITIONS = 60;

export const MAX_FACINGS = 99;

export const MAX_DEPTH = 99;

export const MAX_STACK = 20;

/** Positions one fixture may hold (a full 50 × 20 gondola with a few SKUs per shelf). */
export const MAX_FIXTURE_POSITIONS = 2000;

/**
 * Upper-case letters, digits and dashes, starting with a letter or digit, 1–16 long.
 * Matches "A-03", "CHILL1"; rejects "-A", "a-03". https://regex101.com/?regex=%5E%5BA-Z0-9%5D%5BA-Z0-9-%5D%7B0%2C15%7D%24&testString=A-03%0ACHILL1%0A-A%0Aa-03
 */
export const FIXTURE_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{0,15}$/;

export const PLANOGRAM_SLOT_STATUSES = ["ok", "replenish", "out_of_stock", "backstock"] as const;

export const PLANOGRAM_SLOT_STATUS_LABELS: Readonly<Record<PlanogramSlotStatus, string>> = {
  ok: "On shelf",
  replenish: "Fill the shelf",
  out_of_stock: "Out of stock",
  backstock: "More than the shelf holds",
};

/**
 * The status of one slot (D-186). Branch-wide figures, because stock is kept per location and
 * not per shelf: out of stock at zero, fill the shelf below the minimum, backstock when the
 * branch holds more than all its slots for the SKU take.
 */
export function slotStatus(input: {
  readonly onHandMilli: number;
  readonly minDisplayMilli: number;
  readonly branchCapacityMilli: number;
}): PlanogramSlotStatus {
  if (input.onHandMilli <= 0) return "out_of_stock";
  if (input.onHandMilli < input.minDisplayMilli) return "replenish";
  if (input.onHandMilli > input.branchCapacityMilli) return "backstock";
  return "ok";
}

const UNIT_MILLI = 1000;

/** Capacity of a slot: as entered, else facings × depth × stack whole units. */
export function slotCapacityMilli(position: {
  readonly facings: number;
  readonly depth: number;
  readonly stack: number;
  readonly capacityMilli: number | null;
}): number {
  return position.capacityMilli ?? position.facings * position.depth * position.stack * UNIT_MILLI;
}

/** Minimum on show: as entered, else one full row of facings (never above the capacity). */
export function slotMinDisplayMilli(position: {
  readonly facings: number;
  readonly depth: number;
  readonly stack: number;
  readonly capacityMilli: number | null;
  readonly minDisplayMilli: number | null;
}): number {
  return Math.min(
    position.minDisplayMilli ?? position.facings * UNIT_MILLI,
    slotCapacityMilli(position),
  );
}

// ---------------------------------------------------------------------------- shelf labels

export const ESL_CHANGE_KINDS = ["added", "changed", "removed"] as const;

export const ESL_LABEL_STATUSES = ["pending", "shown", "failed"] as const;

export const ESL_LABEL_STATUS_LABELS: Readonly<Record<EslLabelStatus, string>> = {
  pending: "Waiting for the label",
  shown: "On the label",
  failed: "Label failed",
};

export const MAX_ESL_FEED_PAGE = 1000;

export const DEFAULT_ESL_FEED_PAGE = 500;

export const ESL_EXPORT_FORMATS = ["json", "csv"] as const;
