/**
 * Zod-free constants of `schemas/retail-media.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/retail-media.ts` re-exports them.
 */
import { divRoundHalfUp, paisa, type Paisa } from "../money";
import type {
  AdBookingShape,
  AdBookingStatus,
  AdPlacement,
  AdPricing,
  AdUnit,
  SponsoredSlot,
} from "../schemas/retail-media";

/** Per-thousand pricing is a rate for 1,000 plays or views. */
const UNITS_PER_RATE = 1000n;

/** How many plays or views a per-thousand budget pays for (the rest of a thousand is not sold). */
export function adUnitsWithinBudget(budgetPaisa: Paisa, ratePerThousandPaisa: Paisa): number {
  return Number((BigInt(budgetPaisa) * UNITS_PER_RATE) / BigInt(ratePerThousandPaisa));
}

/**
 * What a booking costs: a fixed fee as booked; per thousand, the plays or views at the rate
 * (half a paisa rounds up), never more than the budget.
 */
export function adChargePaisa(
  booking: {
    readonly pricing: AdPricing;
    readonly amountPaisa: Paisa;
    readonly ratePerThousandPaisa: Paisa | null;
  },
  units: number,
): Paisa {
  if (booking.pricing === "flat" || booking.ratePerThousandPaisa === null) {
    return booking.amountPaisa;
  }
  const used = divRoundHalfUp(BigInt(units) * BigInt(booking.ratePerThousandPaisa), UNITS_PER_RATE);
  const budget = BigInt(booking.amountPaisa);
  return paisa(Number(used < budget ? used : budget));
}

export const AD_PLACEMENTS = ["customer_display", "in_store_screen", "sponsored_product"] as const;

export const AD_PLACEMENT_LABELS: Readonly<Record<AdPlacement, string>> = {
  customer_display: "Customer displays",
  in_store_screen: "In-store screens",
  sponsored_product: "Sponsored products",
};

/** Display placements carry pictures; sponsored products carry products. */
export const DISPLAY_AD_PLACEMENTS: readonly AdPlacement[] = [
  "customer_display",
  "in_store_screen",
];

export const AD_BOOKING_STATUSES = ["draft", "confirmed", "cancelled"] as const;

export const AD_BOOKING_STATUS_LABELS: Readonly<Record<AdBookingStatus, string>> = {
  draft: "Draft",
  confirmed: "Booked",
  cancelled: "Cancelled",
};

export const AD_PRICING = ["flat", "per_thousand"] as const;

export const AD_PRICING_LABELS: Readonly<Record<AdPricing, string>> = {
  flat: "Fixed fee for the period",
  per_thousand: "Per 1,000 plays or views, up to a budget",
};

export const SPONSORED_SLOTS = ["search", "category", "home"] as const;

export const SPONSORED_SLOT_LABELS: Readonly<Record<SponsoredSlot, string>> = {
  search: "Search results",
  category: "Category pages",
  home: "Home page",
};

export const AD_EVENT_KINDS = ["impression", "click"] as const;

/**
 * What makes a booking inconsistent, as field issues: the end before the start, a rate missing
 * or given wrongly for the pricing, pictures on a sponsored booking or products on a display one.
 */
export function adBookingIssues(
  booking: AdBookingShape,
): { readonly path: string; readonly message: string }[] {
  const display = DISPLAY_AD_PLACEMENTS.includes(booking.placement);
  const checks: readonly [boolean, string, string][] = [
    [booking.endsOn < booking.startsOn, "endsOn", "The booking must end on or after it starts"],
    [
      booking.pricing === "per_thousand" && booking.ratePerThousandPaisa === null,
      "ratePerThousandPaisa",
      "Give the rate per 1,000",
    ],
    [
      booking.pricing === "flat" && booking.ratePerThousandPaisa !== null,
      "ratePerThousandPaisa",
      "A fixed fee has no rate per 1,000",
    ],
    [display && booking.creatives.length === 0, "creatives", "Add at least one picture"],
    [display && booking.productIds.length > 0, "productIds", "Display ads carry pictures only"],
    [!display && booking.productIds.length === 0, "productIds", "Add at least one product"],
    [!display && booking.creatives.length > 0, "creatives", "Sponsored products carry no pictures"],
    [!display && booking.slots.length === 0, "slots", "Choose where the products show"],
    [display && booking.slots.length > 0, "slots", "Display ads have no store places"],
    [display && booking.keywords.length > 0, "keywords", "Display ads have no search words"],
  ];
  return checks.filter(([bad]) => bad).map(([, path, message]) => ({ path, message }));
}

// Proof of play and billing (ADS-02, D-225) ---------------------------------------------------

/** What a booking delivers: plays of its pictures, or views of its sponsored products. */
export const AD_UNITS = ["play", "view"] as const;

export function adUnitOf(placement: AdPlacement): AdUnit {
  return DISPLAY_AD_PLACEMENTS.includes(placement) ? "play" : "view";
}

export const AD_BILL_STATUSES = ["posted", "cancelled"] as const;
