/**
 * Couriers for out-of-area orders and the map service (task 7.9, INT-03, INT-11, ONL-18, D-171):
 * booking a parcel with Pathao, Steadfast, RedX or Paperfly, its label and tracking, the
 * courier's cash-on-delivery remittance matched to our parcels, and address search on the map.
 */
import { z } from "zod";
import { type GeoPoint } from "../geo";
import type { CourierRiskCheckDto } from "./courier-locations";
import {
  businessDateSchema,
  dateRangeQueryShape,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  textSchema,
} from "./common";
import {
  COURIER_BOOKING_STATUSES,
  COURIER_PROVIDERS,
  type CourierBookingStatus,
  type CourierProvider,
} from "./integrations";

const NOTE_MAX = 500;
const REASON_MAX = 200;
const CONSIGNMENT_MAX = 60;
const REFERENCE_MAX = 60;
const PARCEL_MAX_GRAMS = 50_000;
const MAX_REMITTANCE_LINES = 5000;
const MAX_LINE_PAISA = 100_000_000_000;
const QUERY_MIN = 2;
const QUERY_MAX = 100;
const LAT_LIMIT = 90;
const LNG_LIMIT = 180;
const PLACE_ID_MAX = 300;

export const COURIER_BOOKING_STATUS_LABELS: Readonly<Record<CourierBookingStatus, string>> = {
  requested: "Being booked",
  booked: "Booked, waiting for pickup",
  picked_up: "Picked up by the courier",
  in_transit: "On the way",
  delivered: "Delivered",
  returned: "Returned to us",
  cancelled: "Cancelled",
  failed: "Booking failed",
};

/** Statuses after which nothing more happens to a parcel. */
export const COURIER_FINAL_STATUSES: readonly CourierBookingStatus[] = [
  "delivered",
  "returned",
  "cancelled",
  "failed",
];

export const createCourierBookingBodySchema = z.strictObject({
  id: idSchema,
  /** A packed order whose fulfilment is `courier`. */
  orderId: idSchema,
  courier: z.enum(COURIER_PROVIDERS),
  /** The packed parcel's weight; couriers charge by weight band. */
  weightGrams: z.int().min(1).max(PARCEL_MAX_GRAMS),
  /** For the courier's rider (e.g. "fragile", "call before coming"). */
  instructions: nullableTextSchema(NOTE_MAX).default(null),
  /**
   * INT-13 (D-215): book a COD parcel although the customer's phone check says high risk; needs
   * `courier.risk.override` and is audited.
   */
  acceptRisk: z.boolean().default(false),
});

export const cancelCourierBookingBodySchema = z.strictObject({
  reason: textSchema(REASON_MAX),
});

export const courierBookingListQuerySchema = listQuerySchema({
  sort: ["createdAt", "codPaisa"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    courier: z.enum(COURIER_PROVIDERS).optional(),
    status: z.enum(COURIER_BOOKING_STATUSES).optional(),
    orderId: idSchema.optional(),
    /** Delivered parcels whose cash the courier has not paid us yet. */
    unremitted: z.enum(["true", "false"]).optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface CourierBookingEventDto {
  readonly status: CourierBookingStatus;
  readonly note: string | null;
  readonly at: string;
}

export interface CourierBookingDto {
  readonly id: string;
  readonly order: { readonly id: string; readonly number: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly courier: CourierProvider;
  readonly status: CourierBookingStatus;
  readonly consignmentId: string | null;
  readonly trackingCode: string | null;
  readonly trackingUrl: string | null;
  /** Cash the courier collects from the customer (0 for orders paid online). */
  readonly codPaisa: number;
  /** What the courier reports it collected, once delivered. */
  readonly collectedPaisa: number | null;
  /** The courier's charge, when it tells us (booking answer or remittance). */
  readonly chargePaisa: number | null;
  readonly weightGrams: number;
  readonly instructions: string | null;
  readonly recipient: {
    readonly name: string;
    readonly phone: string;
    readonly address: string;
    readonly district: string | null;
  };
  readonly error: string | null;
  /** INT-13: the phone check made before booking, if any, and who accepted a high risk. */
  readonly riskCheck: CourierRiskCheckDto | null;
  readonly riskAcceptedBy: { readonly id: string; readonly name: string } | null;
  readonly remittanceId: string | null;
  readonly events: readonly CourierBookingEventDto[];
  readonly bookedBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
  readonly bookedAt: string | null;
  readonly deliveredAt: string | null;
  readonly returnedAt: string | null;
  readonly cancelledAt: string | null;
}

// COD remittance (INT-03) ------------------------------------------------------------------------

export const COURIER_REMITTANCE_STATUSES = ["draft", "posted", "cancelled"] as const;
export type CourierRemittanceStatus = (typeof COURIER_REMITTANCE_STATUSES)[number];
export const COURIER_REMITTANCE_STATUS_LABELS: Readonly<Record<CourierRemittanceStatus, string>> = {
  draft: "Draft",
  posted: "Posted",
  cancelled: "Cancelled",
};

export const REMITTANCE_LINE_MATCHES = [
  "matched",
  "unmatched",
  "amount_mismatch",
  "not_delivered",
  "duplicate",
] as const;
export type RemittanceLineMatch = (typeof REMITTANCE_LINE_MATCHES)[number];
export const REMITTANCE_LINE_MATCH_LABELS: Readonly<Record<RemittanceLineMatch, string>> = {
  matched: "Matched",
  unmatched: "Not one of our parcels",
  amount_mismatch: "Cash differs from the order",
  not_delivered: "Not delivered in our records",
  duplicate: "Already remitted",
};

export const courierRemittanceLineInputSchema = z.strictObject({
  /** The courier's consignment id (or tracking code) of the parcel. */
  consignmentId: z.string().trim().min(1).max(CONSIGNMENT_MAX),
  /** Cash collected from the customer for this parcel. */
  codPaisa: z.int().min(0).max(MAX_LINE_PAISA),
  /** The courier's charge for this parcel (delivery, COD fee, return fee). */
  feePaisa: z.int().min(0).max(MAX_LINE_PAISA).default(0),
});

export const createCourierRemittanceBodySchema = z
  .strictObject({
    id: idSchema,
    courier: z.enum(COURIER_PROVIDERS),
    /** The day the courier paid into the bank. */
    paidOn: businessDateSchema,
    /** The courier's payment or invoice reference. */
    reference: textSchema(REFERENCE_MAX),
    /** The bank account (cash account of kind bank) the money landed in. */
    cashAccountId: idSchema,
    /** What the bank shows arrived: Σ cash − Σ charges (negative when charges exceed cash). */
    netPaisa: z.int().min(-MAX_LINE_PAISA).max(MAX_LINE_PAISA),
    lines: z.array(courierRemittanceLineInputSchema).min(1).max(MAX_REMITTANCE_LINES),
    note: nullableTextSchema(NOTE_MAX).default(null),
  })
  .refine(
    (body) =>
      new Set(body.lines.map((line) => line.consignmentId.toUpperCase())).size ===
      body.lines.length,
    { error: "Each parcel once", path: ["lines"] },
  );

export const postCourierRemittanceBodySchema = z.strictObject({
  /**
   * Lines that are not ours, differ or are not delivered: post them anyway (cash → other income,
   * charges → courier charges), with a note. Off: posting is refused while any remain.
   */
  acceptExceptions: z.boolean().default(false),
  note: nullableTextSchema(NOTE_MAX).default(null),
});

export const courierRemittanceListQuerySchema = listQuerySchema({
  sort: ["paidOn", "createdAt", "netPaisa"],
  defaultSort: "-paidOn",
  filters: {
    courier: z.enum(COURIER_PROVIDERS).optional(),
    status: z.enum(COURIER_REMITTANCE_STATUSES).optional(),
    ...dateRangeQueryShape,
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface CourierRemittanceLineDto {
  readonly id: string;
  readonly lineNo: number;
  readonly consignmentId: string;
  readonly codPaisa: number;
  readonly feePaisa: number;
  readonly match: RemittanceLineMatch;
  readonly bookingId: string | null;
  readonly order: { readonly id: string; readonly number: string } | null;
  /** What our records say the courier should have collected, when it differs. */
  readonly expectedPaisa: number | null;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
}

export interface CourierRemittanceDto {
  readonly id: string;
  readonly courier: CourierProvider;
  readonly paidOn: string;
  readonly reference: string;
  readonly cashAccount: { readonly id: string; readonly name: string };
  readonly status: CourierRemittanceStatus;
  readonly codPaisa: number;
  readonly feePaisa: number;
  readonly netPaisa: number;
  readonly matchedLines: number;
  readonly exceptionLines: number;
  readonly note: string | null;
  readonly journalEntryId: string | null;
  readonly createdBy: { readonly id: string; readonly name: string };
  readonly postedBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
  readonly postedAt: string | null;
  readonly lines: readonly CourierRemittanceLineDto[];
}

// Maps (INT-11) ----------------------------------------------------------------------------------

export const MAP_PROVIDERS = ["google", "barikoi"] as const;
export type MapProvider = (typeof MAP_PROVIDERS)[number];

export const mapAutocompleteQuerySchema = z
  .strictObject({
    q: z.string().trim().min(QUERY_MIN).max(QUERY_MAX),
    /** Bias results near this point (the shop or the customer's location). */
    lat: z.coerce.number().min(-LAT_LIMIT).max(LAT_LIMIT).optional(),
    lng: z.coerce.number().min(-LNG_LIMIT).max(LNG_LIMIT).optional(),
  })
  .refine((query) => (query.lat === undefined) === (query.lng === undefined), {
    error: "Give both lat and lng",
    path: ["lat"],
  });

export const mapPlaceParamSchema = z.strictObject({
  placeId: z.string().trim().min(1).max(PLACE_ID_MAX),
});

export const mapReverseQuerySchema = z.strictObject({
  lat: z.coerce.number().min(-LAT_LIMIT).max(LAT_LIMIT),
  lng: z.coerce.number().min(-LNG_LIMIT).max(LNG_LIMIT),
});

export interface MapSuggestionDto {
  readonly placeId: string;
  /** The main line ("House 12, College Road"). */
  readonly text: string;
  /** The rest ("Sadar, Bogura"). */
  readonly secondary: string | null;
}

/** A place, with the address parts the checkout form fills in. */
export interface MapPlaceDto {
  readonly placeId: string;
  readonly text: string;
  readonly location: GeoPoint;
  readonly area: string | null;
  readonly upazila: string | null;
  readonly district: string | null;
  readonly postcode: string | null;
}
