/**
 * Online orders (ONL-01…13, phase 5): delivery zones and slots, carts, orders and their items and
 * events, storefront banners. Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import { geoPointSchema, type GeoPoint } from "../geo";
import type { CourierBookingDto } from "./couriers";
import type { GeocodedAddressDto } from "./geocoding";
import type { OrderOnlinePaymentDto } from "./online-payments";
import type { RiderTripStatus } from "./rider-trips";
import {
  businessDateSchema,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  nonNegativeMilliQtySchema,
  nonNegativePaisaSchema,
  ORDERED_RANGE_ERROR,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import {
  ORDER_BOARD_FILTERS,
  ORDER_FULFILMENTS,
  ORDER_RETURN_REASONS,
  ORDER_SOURCES,
  type BANNER_PLACEMENTS,
  type DELIVERY_PROOF_MODES,
  type DELIVERY_PROOF_TYPES,
  type DELIVERY_SPEEDS,
  type ORDER_ITEM_STATUSES,
  type ORDER_PAYMENT_METHODS,
  type ORDER_STATUSES,
  type SUBSTITUTION_PREFERENCES,
} from "../constants/orders";
export {
  BANNER_PLACEMENTS,
  DELIVERY_PROOF_MODES,
  DELIVERY_PROOF_MODE_LABELS,
  DELIVERY_PROOF_TYPES,
  DELIVERY_SPEEDS,
  DELIVERY_SPEED_LABELS,
  OPEN_ORDER_STATUSES,
  ORDER_BOARD_FILTERS,
  ORDER_FULFILMENTS,
  ORDER_ITEM_STATUSES,
  ORDER_PAYMENT_METHODS,
  ORDER_RETURN_REASONS,
  ORDER_RETURN_REASON_LABELS,
  ORDER_SOURCES,
  ORDER_SOURCE_LABELS,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  ORDER_TRANSITIONS,
  SUBSTITUTION_PREFERENCES,
  SUBSTITUTION_PREFERENCE_LABELS,
  WEEKDAYS,
  WEEKDAY_LABELS,
  canMoveOrder,
  commerceDeadlines,
  maxAdvanceNotReadyPaisa,
} from "../constants/orders";
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type OrderFulfilment = (typeof ORDER_FULFILMENTS)[number];
export type OrderSource = (typeof ORDER_SOURCES)[number];
export type OrderPaymentMethod = (typeof ORDER_PAYMENT_METHODS)[number];
export type OrderItemStatus = (typeof ORDER_ITEM_STATUSES)[number];
export type SubstitutionPreference = (typeof SUBSTITUTION_PREFERENCES)[number];
export type DeliverySpeed = (typeof DELIVERY_SPEEDS)[number];
export type OrderReturnReason = (typeof ORDER_RETURN_REASONS)[number];
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number];

export const orderListQuerySchema = listQuerySchema({
  sort: ["placedAt", "slotDate"],
  defaultSort: "-placedAt",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(ORDER_BOARD_FILTERS).optional(),
    fulfilment: z.enum(ORDER_FULFILMENTS).optional(),
    source: z.enum(ORDER_SOURCES).optional(),
    assignedTo: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export const orderNoteBodySchema = z.strictObject({ note: textSchema(300).optional() });

export const cancelOrderBodySchema = z.strictObject({ reason: textSchema(300) });

/** ONL-06: what was picked for each line; a substitute replaces the line's product. */
export const pickOrderBodySchema = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        itemId: idSchema,
        pickedMilli: nonNegativeMilliQtySchema,
        substituteVariantId: idSchema.nullable().default(null),
        /** ONL-19: for "call me first", the customer agreed to the substitute on the phone. */
        customerApproved: z.boolean().default(false),
        note: textSchema(200).optional(),
      }),
    )
    .min(1)
    .max(200)
    .refine((lines) => new Set(lines.map((line) => line.itemId)).size === lines.length, {
      error: "A line is listed twice",
    }),
});

export const assignOrderBodySchema = z.strictObject({ userId: idSchema });

/** ONL-08: the cash taken at the door (0 for a credit order). */
export const deliverOrderBodySchema = z.strictObject({
  codCollectedPaisa: nonNegativePaisaSchema,
  note: textSchema(300).optional(),
  /**
   * ONL-31: products the customer did not accept at the door. They come back (a partial return of
   * the sale) and the cash to collect is recalculated before it is checked.
   */
  rejected: z
    .array(
      z.strictObject({
        variantId: idSchema,
        qtyMilli: positiveMilliQtySchema,
        reason: z.enum(ORDER_RETURN_REASONS),
      }),
    )
    .max(100)
    .refine((lines) => new Set(lines.map((line) => line.variantId)).size === lines.length, {
      error: "A product is listed twice",
    })
    .default([]),
  /** ONL-15 (D-172): the code the customer got by SMS, when the branch asks for one. */
  otp: z
    .string()
    .trim()
    // 4–6 digits: "4821" matches, "48a1" does not.
    // https://regex101.com/?regex=%5E%5Cd%7B4%2C6%7D%24&testString=4821
    .regex(/^\d{4,6}$/, { error: "Enter the customer's code" })
    .optional(),
  /** ONL-15: a photo of the handover (upload with purpose `delivery_proof` first). */
  proofFileId: idSchema.optional(),
  /**
   * ONL-30 (D-210): a door QR the customer paid (`POST /orders/:id/door-qr`). Its amount and
   * `codCollectedPaisa` (cash) together must be the cash on delivery due.
   */
  codQrIntentId: idSchema.optional(),
  /** Where the rider was at the handover. */
  location: geoPointSchema.optional(),
});
export type DeliveryProofMode = (typeof DELIVERY_PROOF_MODES)[number];
export type DeliveryProofType = (typeof DELIVERY_PROOF_TYPES)[number];

export interface DeliveryProofDto {
  readonly type: DeliveryProofType;
  readonly photo: { readonly id: string; readonly url: string } | null;
  readonly location: GeoPoint | null;
  readonly at: string;
}

/** ONL-15: the rider's position, sent every few seconds while out with orders. */
export const riderLocationBodySchema = z.strictObject({
  lat: geoPointSchema.shape.lat,
  lng: geoPointSchema.shape.lng,
  /** GPS accuracy in whole metres. */
  accuracyM: z.int().min(0).max(100_000).optional(),
});

export interface RiderLocationDto {
  readonly lat: number;
  readonly lng: number;
  readonly accuracyM: number | null;
  readonly at: string;
}

/** ONL-15: which branch's stops the rider is looking at (all their branches when left out). */
export const riderRouteQuerySchema = z.strictObject({ branchId: idSchema.optional() });

/** ONL-15: the rider's own order of stops (all of their open orders, each once). */
export const riderRouteBodySchema = z.strictObject({
  orderIds: z
    .array(idSchema)
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, { error: "An order is listed twice" }),
});

export interface RiderStopDto {
  readonly position: number;
  readonly order: {
    readonly id: string;
    readonly number: string;
    readonly status: OrderStatus;
    readonly contactName: string;
    /** Masked (`0171****678`) when `phoneMasked`: call through `POST /orders/:id/calls`. */
    readonly contactPhone: string;
    readonly phoneMasked?: boolean;
    readonly address: Readonly<Record<string, unknown>> | null;
    readonly slotDate: string | null;
    readonly slot: { readonly startTime: string; readonly endTime: string } | null;
    readonly etaAt: string | null;
    readonly codDuePaisa: number;
    readonly totalPaisa: number;
  };
  readonly location: GeoPoint | null;
  /** From the previous stop (the shop for the first), when both are pinned. */
  readonly legM: number | null;
  /** Opens turn-by-turn directions in the phone's map app. */
  readonly navigationUrl: string;
}

export interface RiderRouteDto {
  readonly branch: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly location: GeoPoint | null;
  };
  /** `rider` when the rider set the order, else `suggested` (nearest stop next). */
  readonly ordering: "rider" | "suggested";
  readonly stops: readonly RiderStopDto[];
  readonly totalM: number | null;
  readonly proof: DeliveryProofMode;
  readonly shareLocation: boolean;
}

/** ONL-15: the public tracking page of an order (signed link in the SMS; no sign-in). */
export interface PublicOrderTrackingDto {
  readonly shop: string;
  readonly orderNumber: string;
  readonly branch: { readonly name: string; readonly phone: string | null };
  readonly status: OrderStatus;
  readonly fulfilment: OrderFulfilment;
  readonly placedAt: string;
  readonly etaAt: string | null;
  readonly deliveredAt: string | null;
  readonly events: readonly { readonly status: OrderStatus; readonly at: string }[];
  /** While out for delivery with our rider and sharing is on. */
  readonly rider: { readonly name: string; readonly location: RiderLocationDto | null } | null;
  /** ONL-29 (D-210): the shop's number that puts the customer through to the rider. */
  readonly riderCallNumber?: string | null;
  readonly courier: {
    readonly name: string;
    readonly trackingCode: string | null;
    readonly trackingUrl: string | null;
  } | null;
}

/** ONL-31: the rider asks for the order to be taken back, with a reason code. */
export const returnRequestBodySchema = z.strictObject({
  reason: z.enum(ORDER_RETURN_REASONS),
  note: textSchema(300).optional(),
});

export const returnOrderBodySchema = z.strictObject({
  /** ONL-31 (default other). */
  reasonCode: z.enum(ORDER_RETURN_REASONS).default("other"),
  reason: textSchema(300),
  /** Goods back on the shelf (default) or to the damaged location. */
  restock: z.boolean().default(true),
});

/** ONL-08: cash on delivery handed in to the cashier's open shift. */
export const codSettlementBodySchema = z.strictObject({
  id: idSchema,
  orderIds: z
    .array(idSchema)
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, { error: "An order is listed twice" }),
  /**
   * ONL-32: the cash the rider actually handed over, counted by the cashier. Left out = exactly
   * what the orders took. A difference is the rider's variance.
   */
  countedPaisa: nonNegativePaisaSchema.optional(),
});

/** ONL-32: the riders' deposits and their variances. */
export const codDepositListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    branchId: idSchema.optional(),
    riderId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
    withVariance: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface CodDepositDto {
  readonly id: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly rider: { readonly id: string; readonly name: string } | null;
  readonly cashier: { readonly id: string; readonly name: string };
  readonly shiftId: string;
  readonly businessDate: string;
  readonly orderCount: number;
  readonly expectedPaisa: number;
  readonly countedPaisa: number;
  /** Counted − expected: negative is short. */
  readonly variancePaisa: number;
  readonly createdAt: string;
}

/** Totals of the listed deposits per rider. */
export interface CodDepositReportDto {
  readonly deposits: readonly CodDepositDto[];
  readonly riders: readonly {
    readonly rider: { readonly id: string; readonly name: string } | null;
    readonly deposits: number;
    readonly expectedPaisa: number;
    readonly countedPaisa: number;
    readonly variancePaisa: number;
  }[];
}

export const codDueQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
  assignedTo: idSchema.optional(),
});

export interface OrderItemDto {
  readonly id: string;
  readonly lineNo: number;
  readonly variant: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly productName: string;
    readonly unitCode: string;
  };
  readonly qtyMilli: number;
  readonly pickedMilli: number | null;
  readonly unitPricePaisa: number;
  readonly lineTotalPaisa: number;
  readonly substitute: { readonly id: string; readonly sku: string; readonly name: string } | null;
  readonly status: OrderItemStatus;
  readonly note: string | null;
  /** ONL-19: the line's own choice, else the order's. Always set by the API. */
  readonly substitution?: SubstitutionPreference;
}

export interface OrderEventDto {
  readonly status: OrderStatus;
  readonly note: string | null;
  readonly actor: { readonly id: string; readonly name: string } | null;
  readonly at: string;
}

export interface OrderDto {
  readonly id: string;
  readonly number: string;
  readonly status: OrderStatus;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly contactName: string;
  /** Masked for riders and pickers when `online.maskCustomerPhone` is on (ONL-29). */
  readonly contactPhone: string;
  readonly phoneMasked?: boolean;
  readonly fulfilment: OrderFulfilment;
  readonly address: Readonly<Record<string, unknown>> | null;
  readonly zone: { readonly id: string; readonly name: string } | null;
  readonly slotDate: string | null;
  readonly slot: { readonly startTime: string; readonly endTime: string } | null;
  readonly source: OrderSource;
  readonly paymentMethod: OrderPaymentMethod;
  /** ONL-14 (D-170): set for orders paid online, else null. Always set by the API. */
  readonly onlinePayment?: OrderOnlinePaymentDto | null;
  /** ONL-18 (D-171): the live (or last) courier booking of a courier order. Always set by the API. */
  readonly courier?: CourierBookingDto | null;
  /** ONL-15 (D-172): how the handover was proven, once delivered by our rider. */
  readonly deliveryProof?: DeliveryProofDto | null;
  /** ONL-15: the rider's latest position while the order is out. */
  readonly riderLocation?: RiderLocationDto | null;
  /** ONL-15: the public tracking link (also sent by SMS). */
  readonly trackingUrl?: string | null;
  /** ONL-17: the scheduled or recurring order that placed it. */
  readonly scheduleId?: string | null;
  /** ONL-27 (D-209): the bay a packed order waits in for its rider. Always set by the API. */
  readonly bay: string | null;
  /**
   * INT-15 (D-216): the address as Barikoi read it (admin levels, point), kept beside the typed
   * address; courier location mapping falls back on it. Always set by the API (null until read).
   */
  readonly geocoded: GeocodedAddressDto | null;
  /** ONL-28 (D-209): the rider trip that carries it. Always set by the API. */
  readonly trip: {
    readonly id: string;
    readonly number: string;
    readonly status: RiderTripStatus;
  } | null;
  /** INT-11 (D-171): straight-line metres from the branch to the pinned address, when both are known. */
  readonly distanceM?: number | null;
  /** ONL-19. Always set by the API. */
  readonly substitutionPreference?: SubstitutionPreference;
  /** ONL-21. Always set by the API. */
  readonly speed?: DeliverySpeed;
  /** VAT-22: the VAT inside the delivery fee (the sale's once packed). Always set by the API. */
  readonly deliveryVatPaisa?: number;
  /** VAT-22: the delivery charge\'s VAT rate. Always set by the API. */
  readonly deliveryVatRateBp?: number;
  /** ONL-20: when the order is expected (delivery) or ready (pickup). Always set by the API. */
  readonly etaAt?: string | null;
  /** ONL-20: when the customer was told it is late. Always set by the API. */
  readonly delayNotifiedAt?: string | null;
  /** ONL-33: guideline deadlines — hand over to delivery, and deliver. Always set by the API. */
  readonly handoverBy?: string | null;
  readonly deliverBy?: string | null;
  /** ONL-33: deadlines passed while the order was still open. Always set by the API. */
  readonly overdue?: readonly ("handover" | "delivery")[];
  /** ONL-31: the rider's request to take it back. Always set by the API. */
  readonly returnRequest?: {
    readonly reason: OrderReturnReason;
    readonly note: string | null;
    readonly at: string;
    readonly by: { readonly id: string; readonly name: string } | null;
  } | null;
  /** ONL-31: the cash due was reduced by goods refused at the door. Always set by the API. */
  readonly rejectedPaisa?: number;
  readonly subtotalPaisa: number;
  readonly discountPaisa: number;
  readonly deliveryFeePaisa: number;
  readonly pointsRedeemed: number;
  readonly pointsValuePaisa: number;
  readonly totalPaisa: number;
  readonly couponCode: string | null;
  readonly note: string | null;
  /** The sale it became at packing (ONL-07). */
  readonly sale: { readonly id: string; readonly invoiceNo: string } | null;
  readonly assignedTo: { readonly id: string; readonly name: string } | null;
  /** Cash on delivery the rider is to collect (after packing). */
  readonly codDuePaisa: number;
  readonly codCollectedPaisa: number | null;
  /** ONL-30 (D-210): paid at the door by Bangla QR instead of cash. */
  readonly codQrPaisa?: number;
  readonly codSettledAt: string | null;
  readonly items: readonly OrderItemDto[];
  readonly events: readonly OrderEventDto[];
  readonly placedAt: string;
  readonly confirmedAt: string | null;
  readonly packedAt: string | null;
  readonly deliveredAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly enteredBy: { readonly id: string; readonly name: string } | null;
}

export interface CodSettlementDto {
  readonly id: string;
  readonly shiftId: string;
  readonly orders: readonly {
    readonly id: string;
    readonly number: string;
    readonly codCollectedPaisa: number;
  }[];
  readonly totalPaisa: number;
  /** ONL-32. Always set by the API. */
  readonly countedPaisa?: number;
  readonly variancePaisa?: number;
  readonly rider?: { readonly id: string; readonly name: string } | null;
}

/** `GET /orders/cod-held`: cash on delivery a rider has taken and not yet handed in (ONL-08). */
export interface CodHeldDto {
  readonly orderId: string;
  readonly number: string;
  readonly branchId: string;
  readonly assignedTo: { readonly id: string; readonly name: string } | null;
  readonly codCollectedPaisa: number;
  readonly deliveredAt: string | null;
}

/** `GET /orders/riders?branchId`: who can be assigned a delivery at the branch (ONL-08). */
export const orderRidersQuerySchema = z.strictObject({ branchId: idSchema });

export interface OrderRiderDto {
  readonly id: string;
  readonly name: string;
  readonly phone: string | null;
  /** Orders out for delivery with this person now. */
  readonly outForDelivery: number;
}

// APP-11 (D-265): substitutes proposed while picking, answered by the customer in the app -----

export const SUBSTITUTION_PROPOSAL_STATUSES = [
  "pending",
  "approved",
  "declined",
  "expired",
] as const;
export type SubstitutionProposalStatus = (typeof SUBSTITUTION_PROPOSAL_STATUSES)[number];

/** The picker proposes a substitute for a line (`order.pick`). */
export const proposeSubstitutionBodySchema = z.strictObject({
  id: idSchema,
  itemId: idSchema,
  variantId: idSchema,
  qtyMilli: positiveMilliQtySchema,
});

export interface SubstitutionProposalDto {
  readonly id: string;
  readonly orderId: string;
  readonly itemId: string;
  readonly lineNo: number;
  readonly original: {
    readonly variantId: string;
    readonly name: string;
    readonly imageUrl: string | null;
    readonly unitPricePaisa: number;
    readonly qtyMilli: number;
  };
  readonly proposed: {
    readonly variantId: string;
    readonly name: string;
    readonly imageUrl: string | null;
    /** Its shelf price at the branch now, per base unit. */
    readonly unitPricePaisa: number;
  };
  readonly qtyMilli: number;
  readonly status: SubstitutionProposalStatus;
  readonly expiresAt: string;
  readonly answeredAt: string | null;
}
