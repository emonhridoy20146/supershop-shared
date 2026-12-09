/**
 * Zod-free building blocks shared by the request schemas (`schemas/common.ts`) and the clients
 * (8.5, D-237): limits, list paging and sorting shapes, text and date-range checks. A client that
 * needs only these does not load zod. `schemas/common.ts` and the package index re-export them.
 */

/** ৳1 trillion. No single amount field may exceed it; keeps sums far below 2^53. */
export const MAX_AMOUNT_PAISA = 100_000_000_000_000;
/** One billion units. */
export const MAX_QTY_MILLI = 1_000_000_000_000;

/** Control characters other than tab and line breaks: nothing a person types, and PostgreSQL cannot store NUL. */
// eslint-disable-next-line no-control-regex -- the pattern exists to match control characters
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
export const hasNoControlCharacters = (value: string): boolean => !CONTROL_CHARACTERS.test(value);

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

export type SortValue<F extends string> = F | `-${F}`;
export interface SortSpec<F extends string> {
  readonly field: F;
  readonly direction: "asc" | "desc";
}

/** Rejects a range whose `from` is after its `to`. */
export function isOrderedDateRange(range: { from?: string | undefined; to?: string | undefined }) {
  return range.from === undefined || range.to === undefined || range.from <= range.to;
}

export const ORDERED_RANGE_ERROR: { error: string; path: string[] } = {
  error: "The start date must be on or before the end date",
  path: ["to"],
};

/** The active/inactive filter for master data lists. */
export const ACTIVE_FILTERS = ["active", "inactive", "all"] as const;
export type ActiveFilter = (typeof ACTIVE_FILTERS)[number];
