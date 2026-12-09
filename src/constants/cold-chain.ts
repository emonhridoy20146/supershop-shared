/**
 * Zod-free constants of `schemas/cold-chain.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/cold-chain.ts` re-exports them.
 */
import type {
  ColdDeviationKind,
  ColdDispatchCondition,
  ColdProductAction,
  ColdUnitKind,
  DispatchCheckConfig,
  TemperatureBreach,
} from "../schemas/cold-chain";

// Temperatures -----------------------------------------------------------------------------------

/** −40.0 °C … +60.0 °C in tenths of a degree. */
export const MIN_TEMPERATURE_DECI = -400;

export const MAX_TEMPERATURE_DECI = 600;

/** `-185` → "−18.5 °C". */
export function formatTemperature(deci: number): string {
  const sign = deci < 0 ? "−" : "";
  const abs = Math.abs(deci);
  return `${sign}${Math.trunc(abs / 10)}.${abs % 10} °C`;
}

/** Which side of the safe range a reading falls on, or null inside it (limits inclusive). */
export function temperatureBreach(
  readingDeci: number,
  range: { readonly minDeci: number; readonly maxDeci: number },
): TemperatureBreach | null {
  if (readingDeci > range.maxDeci) return "too_warm";
  if (readingDeci < range.minDeci) return "too_cold";
  return null;
}

/** How far outside the range a reading is, in tenths of a degree (0 inside it). */
export function breachMarginDeci(
  readingDeci: number,
  range: { readonly minDeci: number; readonly maxDeci: number },
): number {
  if (readingDeci > range.maxDeci) return readingDeci - range.maxDeci;
  if (readingDeci < range.minDeci) return range.minDeci - readingDeci;
  return 0;
}

// CLD-01: cold units -----------------------------------------------------------------------------

export const COLD_UNIT_KINDS = [
  "chiller",
  "display_chiller",
  "freezer",
  "ice_cream_freezer",
  "cold_room",
  "cool_box",
] as const;

export const COLD_UNIT_KIND_LABELS: Readonly<Record<ColdUnitKind, string>> = {
  chiller: "Chiller",
  display_chiller: "Display chiller",
  freezer: "Freezer",
  ice_cream_freezer: "Ice-cream freezer",
  cold_room: "Cold room",
  cool_box: "Delivery cool box",
};

/** The usual safe range of each kind, offered when a unit is registered. */
export const COLD_UNIT_DEFAULT_RANGES: Readonly<
  Record<ColdUnitKind, { readonly minDeci: number; readonly maxDeci: number }>
> = {
  chiller: { minDeci: 0, maxDeci: 50 },
  display_chiller: { minDeci: 0, maxDeci: 50 },
  freezer: { minDeci: -250, maxDeci: -180 },
  ice_cream_freezer: { minDeci: -300, maxDeci: -180 },
  cold_room: { minDeci: 0, maxDeci: 40 },
  cool_box: { minDeci: -20, maxDeci: 80 },
};

/** The unit's state now: in range, out of range, no reading for too long, or never read. */
export const COLD_UNIT_STATES = [
  "ok",
  "out_of_range",
  "overdue",
  "no_readings",
  "inactive",
] as const;

// CLD-01: readings -------------------------------------------------------------------------------

export const TEMPERATURE_SOURCES = ["manual", "sensor"] as const;

// CLD-02: deviations -----------------------------------------------------------------------------

export const COLD_DEVIATION_KINDS = ["too_warm", "too_cold", "missed_log"] as const;

export const COLD_DEVIATION_KIND_LABELS: Readonly<Record<ColdDeviationKind, string>> = {
  too_warm: "Too warm",
  too_cold: "Too cold",
  missed_log: "Missed temperature log",
};

export const COLD_DEVIATION_STATUSES = ["open", "acknowledged", "resolved"] as const;

export const COLD_DEVIATION_SEVERITIES = ["minor", "critical"] as const;

/** What was done with the goods in the unit. */
export const COLD_PRODUCT_ACTIONS = [
  "none_needed",
  "moved_to_other_unit",
  "sold_quickly",
  "marked_down",
  "returned_to_supplier",
  "discarded",
] as const;

export const COLD_PRODUCT_ACTION_LABELS: Readonly<Record<ColdProductAction, string>> = {
  none_needed: "No product affected",
  moved_to_other_unit: "Moved to another unit",
  sold_quickly: "Checked and sold first",
  marked_down: "Marked down",
  returned_to_supplier: "Returned to the supplier",
  discarded: "Discarded",
};

export const COLD_STOCK_DOCUMENT_TYPES = ["adjustment", "destruction"] as const;

// CLD-03: dispatch cool-box checks ---------------------------------------------------------------

/** The storage conditions that need a cool-box check before dispatch. */
export const COLD_DISPATCH_CONDITIONS = ["chilled", "frozen"] as const;

/** The safe range for a cool box carrying goods of a condition. */
export function dispatchRange(
  condition: ColdDispatchCondition,
  config: DispatchCheckConfig,
): { readonly minDeci: number; readonly maxDeci: number } {
  return condition === "frozen"
    ? { minDeci: MIN_TEMPERATURE_DECI, maxDeci: config.frozenMaxDeci }
    : { minDeci: config.chilledMinDeci, maxDeci: config.chilledMaxDeci };
}
