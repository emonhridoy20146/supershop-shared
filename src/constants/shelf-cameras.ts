/**
 * Zod-free constants of `schemas/shelf-cameras.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/shelf-cameras.ts` re-exports them.
 */
import type { ShelfFindingKind, ShelfFindingStatus } from "../schemas/shelf-cameras";

export const SHELF_FINDING_KINDS = [
  "gap",
  "low_facings",
  "misplaced",
  "unknown_item",
  "label_missing",
  "price_mismatch",
] as const;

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

export const SHELF_FINDING_STATUS_LABELS: Readonly<Record<ShelfFindingStatus, string>> = {
  open: "Open",
  fixed: "Fixed",
  cleared: "Cleared by a later picture",
  dismissed: "Dismissed",
};

export const MAX_CAPTURE_SLOTS = 1000;

/** No finding of each kind. */
export function emptyFindingCounts(): Record<ShelfFindingKind, number> {
  return Object.fromEntries(SHELF_FINDING_KINDS.map((kind) => [kind, 0])) as Record<
    ShelfFindingKind,
    number
  >;
}
