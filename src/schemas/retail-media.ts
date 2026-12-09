/**
 * Retail media (task 7.E20, ADS-01…02; D-223, D-224). Suppliers book ads: on the counters'
 * customer displays, on in-store screens, or as sponsored products in the app and storefront.
 *
 * - A booking is drafted, then confirmed (which puts a display booking's pictures on a playlist
 *   at its branches and dates), or cancelled. A confirmed booking is live between its dates.
 * - Pricing is a fixed fee for the period, or a rate per thousand plays (screens) or views
 *   (sponsored products) up to the booking's budget. A booking may promise a number of plays or
 *   views (`guaranteedUnits`).
 * - Sponsored products show in the store's search, category pages and home page, always marked
 *   "Sponsored". The server counts a view each time it serves one (`ad_events`), and the shop and
 *   app report taps against a served view, so neither can be made up to inflate a bill.
 * - A booking belongs to one branch (`branchId`), which numbers it and later bills the supplier;
 *   `branchIds` are where the ads run.
 */
import { z } from "zod";
import {
  ORDERED_RANGE_ERROR,
  dateRangeQueryShape,
  isOrderedDateRange,
  businessDateSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  instantSchema,
  listQuerySchema,
  nullableTextSchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import { divRoundHalfUp, paisa, type Paisa } from "../money";
import type { FileRefDto } from "./org";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import type { StoreProductCardDto } from "./store";

const MAX_NAME = 120;
const MAX_NOTE = 1000;
const MAX_TITLE = 120;
const MAX_CREATIVES = 20;
const MAX_PRODUCTS = 20;
const MAX_KEYWORDS = 20;
const MAX_KEYWORD = 40;
const MAX_BRANCHES = 200;
const MAX_PRIORITY = 100;
const DEFAULT_PRIORITY = 50;
const MIN_SECONDS = 3;
const MAX_SECONDS = 300;
const MAX_CLICKS = 100;
const MAX_REASON = 500;
/** Plays or views promised: at most a billion. */
const MAX_UNITS = 1_000_000_000;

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
export type AdPlacement = (typeof AD_PLACEMENTS)[number];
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
export type AdBookingStatus = (typeof AD_BOOKING_STATUSES)[number];
export const AD_BOOKING_STATUS_LABELS: Readonly<Record<AdBookingStatus, string>> = {
  draft: "Draft",
  confirmed: "Booked",
  cancelled: "Cancelled",
};

export const AD_PRICING = ["flat", "per_thousand"] as const;
export type AdPricing = (typeof AD_PRICING)[number];
export const AD_PRICING_LABELS: Readonly<Record<AdPricing, string>> = {
  flat: "Fixed fee for the period",
  per_thousand: "Per 1,000 plays or views, up to a budget",
};

export const SPONSORED_SLOTS = ["search", "category", "home"] as const;
export type SponsoredSlot = (typeof SPONSORED_SLOTS)[number];
export const SPONSORED_SLOT_LABELS: Readonly<Record<SponsoredSlot, string>> = {
  search: "Search results",
  category: "Category pages",
  home: "Home page",
};

export const AD_EVENT_KINDS = ["impression", "click"] as const;
export type AdEventKind = (typeof AD_EVENT_KINDS)[number];

export const adCreativeSchema = z.strictObject({
  /** Chosen by the back office; it becomes the playlist image's id, so plays name it. */
  id: idSchema,
  fileId: idSchema,
  durationSeconds: z.int().min(MIN_SECONDS).max(MAX_SECONDS),
  title: nullableTextSchema(MAX_TITLE).default(null),
});
export type AdCreative = z.output<typeof adCreativeSchema>;

const distinct = <T>(values: readonly T[]) => new Set(values).size === values.length;
const keywordSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_KEYWORD)
  .transform((value) => value.toLowerCase());

/** The fields of a booking that may change while it is a draft. */
const bookingFields = {
  /** The branch that books and bills the ad. */
  branchId: idSchema,
  name: textSchema(MAX_NAME),
  placement: z.enum(AD_PLACEMENTS),
  startsOn: businessDateSchema,
  endsOn: businessDateSchema,
  /** None: every branch. */
  branchIds: z
    .array(idSchema)
    .max(MAX_BRANCHES)
    .refine(distinct, { error: "A branch is listed twice" }),
  pricing: z.enum(AD_PRICING),
  /** Fixed fee: the fee for the whole period. Per thousand: the budget, the most billed. */
  amountPaisa: positivePaisaSchema,
  ratePerThousandPaisa: positivePaisaSchema.nullable(),
  guaranteedUnits: z.int().min(1).max(MAX_UNITS).nullable(),
  /** Display placements: wins over other playlists open at the same time (0–100). */
  priority: z.int().min(0).max(MAX_PRIORITY),
  creatives: z
    .array(adCreativeSchema)
    .max(MAX_CREATIVES)
    .refine((items) => distinct(items.map((item) => item.id)), {
      error: "Two pictures have the same id",
    }),
  productIds: z
    .array(idSchema)
    .max(MAX_PRODUCTS)
    .refine(distinct, { error: "A product is listed twice" }),
  slots: z
    .array(z.enum(SPONSORED_SLOTS))
    .max(SPONSORED_SLOTS.length)
    .refine(distinct, { error: "A place is listed twice" }),
  /** Sponsored products: search words that show them (any word of the search). */
  keywords: z
    .array(keywordSchema)
    .max(MAX_KEYWORDS)
    .refine(distinct, { error: "A word is listed twice" }),
  note: nullableTextSchema(MAX_NOTE),
};

export interface AdBookingShape {
  readonly placement: AdPlacement;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly pricing: AdPricing;
  readonly ratePerThousandPaisa: number | null;
  readonly creatives: readonly unknown[];
  readonly productIds: readonly string[];
  readonly slots: readonly string[];
  readonly keywords: readonly string[];
}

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

export const createAdBookingBodySchema = z
  .strictObject({
    id: idSchema,
    supplierId: idSchema,
    ...bookingFields,
    branchIds: bookingFields.branchIds.default([]),
    ratePerThousandPaisa: bookingFields.ratePerThousandPaisa.default(null),
    guaranteedUnits: bookingFields.guaranteedUnits.default(null),
    priority: bookingFields.priority.default(DEFAULT_PRIORITY),
    creatives: bookingFields.creatives.default([]),
    productIds: bookingFields.productIds.default([]),
    slots: bookingFields.slots.default([]),
    keywords: bookingFields.keywords.default([]),
    note: bookingFields.note.default(null),
  })
  .superRefine((body, ctx) => {
    adBookingIssues(body).forEach((issue) =>
      ctx.addIssue({ code: "custom", message: issue.message, path: [issue.path] }),
    );
  });
export type CreateAdBookingBody = z.output<typeof createAdBookingBodySchema>;

/** A draft changes whole fields; the server checks the result with `adBookingIssues`. */
export const updateAdBookingBodySchema = z
  .strictObject({
    branchId: bookingFields.branchId.optional(),
    name: bookingFields.name.optional(),
    placement: bookingFields.placement.optional(),
    startsOn: bookingFields.startsOn.optional(),
    endsOn: bookingFields.endsOn.optional(),
    branchIds: bookingFields.branchIds.optional(),
    pricing: bookingFields.pricing.optional(),
    amountPaisa: bookingFields.amountPaisa.optional(),
    ratePerThousandPaisa: bookingFields.ratePerThousandPaisa.optional(),
    guaranteedUnits: bookingFields.guaranteedUnits.optional(),
    priority: bookingFields.priority.optional(),
    creatives: bookingFields.creatives.optional(),
    productIds: bookingFields.productIds.optional(),
    slots: bookingFields.slots.optional(),
    keywords: bookingFields.keywords.optional(),
    note: bookingFields.note.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Change at least one field",
  });
export type UpdateAdBookingBody = z.output<typeof updateAdBookingBodySchema>;

export const confirmAdBookingBodySchema = z.strictObject({
  note: nullableTextSchema(MAX_NOTE).default(null),
});

export const cancelAdBookingBodySchema = z.strictObject({
  reason: textSchema(MAX_REASON),
});

export const adBookingListQuerySchema = listQuerySchema({
  sort: ["startsOn", "createdAt", "number"],
  defaultSort: "-startsOn",
  filters: {
    supplierId: idSchema.optional(),
    placement: z.enum(AD_PLACEMENTS).optional(),
    status: z.enum(AD_BOOKING_STATUSES).optional(),
    branchId: idSchema.optional(),
    /** Confirmed and running today. */
    live: z.enum(["true", "false"]).optional(),
  },
});

export interface AdCreativeDto {
  readonly id: string;
  readonly file: FileRefDto;
  readonly durationSeconds: number;
  readonly title: string | null;
}

export interface AdBookingDto {
  readonly id: string;
  readonly number: string;
  readonly supplier: { readonly id: string; readonly name: string };
  /** Books and bills the ad. */
  readonly branch: BranchRefDto;
  readonly name: string;
  readonly placement: AdPlacement;
  readonly status: AdBookingStatus;
  /** Confirmed and running today. */
  readonly live: boolean;
  readonly startsOn: string;
  readonly endsOn: string;
  /** Where the ads run. Empty: every branch. */
  readonly branches: readonly BranchRefDto[];
  readonly pricing: AdPricing;
  readonly amountPaisa: number;
  readonly ratePerThousandPaisa: number | null;
  readonly guaranteedUnits: number | null;
  readonly priority: number;
  readonly creatives: readonly AdCreativeDto[];
  readonly products: readonly { readonly id: string; readonly name: string }[];
  readonly slots: readonly SponsoredSlot[];
  readonly keywords: readonly string[];
  /** Display bookings: the playlist that plays the pictures once confirmed. */
  readonly playlistId: string | null;
  readonly note: string | null;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
  readonly confirmedBy: UserRefDto | null;
  readonly confirmedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly updatedAt: string;
}

// The store and app (sponsored products) -------------------------------------------------------

export const storeSponsoredQuerySchema = z.strictObject({
  branchId: idSchema,
  slot: z.enum(SPONSORED_SLOTS),
  categoryId: idSchema.optional(),
  q: z.string().trim().max(MAX_NAME).optional(),
});

export interface StoreSponsoredItemDto {
  /** The view the server counted; a tap on the product is reported with it. */
  readonly impressionId: string;
  readonly bookingId: string;
  readonly slot: SponsoredSlot;
  /** Always shown with the product: the law and the shop's word require ads to say so. */
  readonly label: "Sponsored";
  readonly product: StoreProductCardDto;
}

export const adClickSchema = z.strictObject({
  /** The view served with the product; one tap counts per view. */
  impressionId: idSchema,
  occurredAt: instantSchema,
});

export const recordAdClicksBodySchema = z.strictObject({
  clicks: z
    .array(adClickSchema)
    .min(1)
    .max(MAX_CLICKS)
    .refine((clicks) => distinct(clicks.map((click) => click.impressionId)), {
      error: "A view is tapped twice",
    }),
});

export interface RecordAdClicksResultDto {
  readonly recorded: number;
  /** Views already tapped. */
  readonly duplicates: number;
  /** Unknown views, or taps too long after the view: not counted. */
  readonly ignored: number;
}

// Proof of play and billing (ADS-02, D-225) ---------------------------------------------------

/** What a booking delivers: plays of its pictures, or views of its sponsored products. */
export const AD_UNITS = ["play", "view"] as const;
export type AdUnit = (typeof AD_UNITS)[number];

export function adUnitOf(placement: AdPlacement): AdUnit {
  return DISPLAY_AD_PLACEMENTS.includes(placement) ? "play" : "view";
}

export const adPerformanceQuerySchema = z
  .strictObject({ ...dateRangeQueryShape })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface AdPerformanceDayDto {
  readonly date: string;
  readonly units: number;
  /** Sponsored views served again to the same visitor within the window: not counted. */
  readonly excluded: number;
  readonly clicks: number;
}

export interface AdPerformanceBranchDto {
  readonly branch: BranchRefDto;
  readonly units: number;
  readonly excluded: number;
  readonly clicks: number;
}

export interface AdPerformanceDto {
  readonly bookingId: string;
  readonly number: string;
  readonly placement: AdPlacement;
  readonly unit: AdUnit;
  /** The period shown: the given dates within the booking's, up to today. */
  readonly from: string;
  readonly to: string;
  /** Completed plays (display) or served views (sponsored) in the period. */
  readonly delivered: number;
  /** The same from the start of the booking up to today. */
  readonly deliveredToDate: number;
  /**
   * Sponsored products (D-227): views in the period served again to the same visitor within
   * `online.sponsoredViewDedupMinutes`, logged but neither counted nor billed (0 for display).
   */
  readonly excluded: number;
  readonly guaranteedUnits: number | null;
  /** Delivered to date as a share of the promise, in basis points (null: nothing promised). */
  readonly guaranteeBp: number | null;
  /** Display bookings: every play reported in the period, finished or not. */
  readonly plays: {
    readonly started: number;
    readonly completed: number;
    readonly playedMs: number;
  } | null;
  /** Sponsored products: taps on served views in the period. */
  readonly clicks: number;
  readonly clickThroughBp: number | null;
  readonly byDay: readonly AdPerformanceDayDto[];
  readonly byBranch: readonly AdPerformanceBranchDto[];
  readonly charge: {
    /** What the booking costs so far, before VAT. */
    readonly toDatePaisa: number;
    /** Before VAT, on bills not cancelled. */
    readonly billedPaisa: number;
    readonly unbilledPaisa: number;
  };
}

export const AD_BILL_STATUSES = ["posted", "cancelled"] as const;
export type AdBillStatus = (typeof AD_BILL_STATUSES)[number];

const MAX_BILL_NOTE = 500;

export const createAdBillBodySchema = z.strictObject({
  id: idSchema,
  /** Bill what was delivered up to this date (default: today, or the booking's end). */
  throughDate: businessDateSchema.optional(),
  note: nullableTextSchema(MAX_BILL_NOTE).default(null),
});

export const cancelAdBillBodySchema = z.strictObject({
  reason: textSchema(MAX_REASON),
});

export const adBillListQuerySchema = listQuerySchema({
  sort: ["businessDate", "number"],
  defaultSort: "-businessDate",
  filters: {
    supplierId: idSchema.optional(),
    bookingId: idSchema.optional(),
    branchId: idSchema.optional(),
    status: z.enum(AD_BILL_STATUSES).optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface AdBillDto {
  readonly id: string;
  /** The tax invoice number (Mushak-6.3). */
  readonly number: string;
  readonly booking: { readonly id: string; readonly number: string; readonly name: string };
  readonly supplier: { readonly id: string; readonly name: string; readonly bin: string | null };
  readonly branch: BranchRefDto;
  readonly businessDate: string;
  readonly throughDate: string;
  readonly unit: AdUnit;
  /** Delivered units billed before this bill and up to it, from the booking's start. */
  readonly unitsFrom: number;
  readonly unitsTo: number;
  readonly netPaisa: number;
  readonly vatRateBp: number;
  readonly vatPaisa: number;
  readonly totalPaisa: number;
  readonly status: AdBillStatus;
  readonly note: string | null;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
  readonly cancelledBy: UserRefDto | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
}

/** The supplier portal's view of a booking: no drafts, no internal people or notes. */
export interface SupplierAdBookingDto {
  readonly id: string;
  readonly number: string;
  readonly name: string;
  readonly placement: AdPlacement;
  readonly status: AdBookingStatus;
  readonly live: boolean;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly branches: readonly BranchRefDto[];
  readonly pricing: AdPricing;
  readonly amountPaisa: number;
  readonly ratePerThousandPaisa: number | null;
  readonly guaranteedUnits: number | null;
  readonly creatives: readonly {
    readonly id: string;
    readonly durationSeconds: number;
    readonly title: string | null;
  }[];
  readonly products: readonly { readonly id: string; readonly name: string }[];
  readonly slots: readonly SponsoredSlot[];
  readonly keywords: readonly string[];
  readonly cancelledAt: string | null;
}

export const supplierAdBookingListQuerySchema = listQuerySchema({
  sort: ["startsOn", "number"],
  defaultSort: "-startsOn",
  filters: {
    placement: z.enum(AD_PLACEMENTS).optional(),
    status: z.enum(["confirmed", "cancelled"]).optional(),
  },
});
