/**
 * Zod-free constants of `schemas/label-scales.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/label-scales.ts` re-exports them.
 */
import type { LabelScaleBlock, LabelScaleState, LabelScaleVendor } from "../schemas/label-scales";

export const LABEL_SCALE_VENDORS = [
  "digi",
  "cas",
  "aclas",
  "rongta",
  "mettler_toledo",
  "bizerba",
  "dibal",
  "generic",
] as const;

export const LABEL_SCALE_VENDOR_LABELS: Readonly<Record<LabelScaleVendor, string>> = {
  digi: "DIGI",
  cas: "CAS",
  aclas: "Aclas",
  rongta: "Rongta",
  mettler_toledo: "Mettler Toledo",
  bizerba: "Bizerba",
  dibal: "Dibal",
  generic: "Other (CSV import)",
};

export const LABEL_SCALE_LOAD_STATUSES = ["loaded", "failed"] as const;

/**
 * `current`: the scale holds today's list. `out_of_date`: prices or PLUs changed since its last
 * load. `failed`: its last load failed. `blocked`: it may not get PLUs (legal verification
 * missing or expired, or more PLUs than it holds).
 */
export const LABEL_SCALE_STATES = [
  "never_loaded",
  "current",
  "out_of_date",
  "failed",
  "blocked",
  "inactive",
] as const;

export const LABEL_SCALE_STATE_LABELS: Readonly<Record<LabelScaleState, string>> = {
  never_loaded: "Never loaded",
  current: "Up to date",
  out_of_date: "Out of date",
  failed: "Last load failed",
  blocked: "Blocked",
  inactive: "Inactive",
};

export const LABEL_SCALE_BLOCKS = ["unverified", "verification_expired", "over_capacity"] as const;

export const LABEL_SCALE_BLOCK_LABELS: Readonly<Record<LabelScaleBlock, string>> = {
  unverified: "Not linked to a verified weighing scale",
  verification_expired: "Legal verification expired",
  over_capacity: "More PLUs than the scale holds",
};

export const DEFAULT_SCALE_PLU_CAPACITY = 4000;

export const MAX_SCALE_PLU_CAPACITY = 99_999;

/** What a scale label's name line holds. */
export const MAX_SCALE_LABEL_NAME = 40;

export const MAX_SCALE_LABEL_TEXT = 500;

/** Grams (milli-kg) of tare a scale can take off. */
export const MAX_SCALE_TARE_MILLI = 9999;

export const LABEL_SCALE_FEED_FORMATS = ["json", "csv"] as const;

/** The first `MAX_SCALE_LABEL_NAME` characters of a name, trimmed. */
export function scaleLabelName(name: string): string {
  return name.trim().slice(0, MAX_SCALE_LABEL_NAME).trim();
}
