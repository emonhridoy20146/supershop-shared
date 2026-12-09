/**
 * Zod-free constants of `schemas/storefront.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/storefront.ts` re-exports them.
 */
import type { BannerState } from "../schemas/storefront";

export const MAX_ZONE_AREAS = 200;

export const MAX_ZONE_POSTCODES = 100;

// ---------------------------------------------------------------------------------------------
// Delivery slots (ONL-02, ONL-20)

/** At most one week: orders for a slot close at most this many minutes before it starts. */
export const MAX_SLOT_CUTOFF_MINUTES = 10_080;

/** Where a banner is in its life: shown now, waiting for its start, past its end, or switched off. */
export const BANNER_STATES = ["live", "scheduled", "ended", "inactive"] as const;

/** The state of a banner at `now`. */
export function bannerState(
  banner: { isActive: boolean; startsAt: string | null; endsAt: string | null },
  now: Date,
): BannerState {
  if (!banner.isActive) return "inactive";
  if (banner.startsAt && Date.parse(banner.startsAt) > now.getTime()) return "scheduled";
  if (banner.endsAt && Date.parse(banner.endsAt) <= now.getTime()) return "ended";
  return "live";
}

// ---------------------------------------------------------------------------------------------
// Featured products (ONL-13)

export const MAX_FEATURED_PRODUCTS = 48;
