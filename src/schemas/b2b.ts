/**
 * B2B and field sales (B2B-01…08, phase 7): the stored values of the business customer, quote,
 * sales order, challan, beat and visit tables. Request and response schemas are added by task
 * 7.11. Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import type { SaleType } from "./catalog";
import { paisa } from "../money";
import { geoPointSchema, type GeoPoint } from "../geo";
import {
  bdPhoneSchema,
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import { binSchema, tinSchema } from "./org";
import { storeAddressSchema, type StoreAddress } from "./store";

export const QUOTE_STATUSES = [
  "draft",
  "pending_approval",
  "sent",
  "accepted",
  "rejected",
  "expired",
  "converted",
  "cancelled",
] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export const QUOTE_STATUS_LABELS: Readonly<Record<QuoteStatus, string>> = {
  draft: "Draft",
  pending_approval: "Waiting for approval",
  sent: "Sent",
  accepted: "Accepted",
  rejected: "Rejected",
  expired: "Expired",
  converted: "Converted to order",
  cancelled: "Cancelled",
};

export const SALES_ORDER_STATUSES = [
  "draft",
  "confirmed",
  "partially_delivered",
  "delivered",
  "closed",
  "cancelled",
] as const;
export type SalesOrderStatus = (typeof SALES_ORDER_STATUSES)[number];
export const SALES_ORDER_STATUS_LABELS: Readonly<Record<SalesOrderStatus, string>> = {
  draft: "Draft",
  confirmed: "Confirmed",
  partially_delivered: "Partly delivered",
  delivered: "Delivered",
  closed: "Closed",
  cancelled: "Cancelled",
};

export const CHALLAN_STATUSES = ["issued", "delivered", "cancelled"] as const;
export type ChallanStatus = (typeof CHALLAN_STATUSES)[number];

/** B2B-07: what a field visit ended with. */
export const VISIT_OUTCOMES = ["order", "collection", "no_order", "closed", "not_visited"] as const;
export type VisitOutcome = (typeof VISIT_OUTCOMES)[number];

export const BEAT_WEEKDAYS = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] as const;
export type BeatWeekday = (typeof BEAT_WEEKDAYS)[number];

// =============================================================================================
// Task 7.11 (D-173): request and response schemas.

const NAME_MAX = 120;
const NOTE_MAX = 500;
const REF_MAX = 60;
const MAX_LINES = 200;
const MAX_TERMS_DAYS = 365;
const MAX_ADDRESSES = 20;
const MAX_BEAT_CUSTOMERS = 200;
const MAX_PRICE_ITEMS = 5000;

export const CHALLAN_STATUS_LABELS: Readonly<Record<ChallanStatus, string>> = {
  issued: "Issued",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
export const VISIT_OUTCOME_LABELS: Readonly<Record<VisitOutcome, string>> = {
  order: "Took an order",
  collection: "Collected payment",
  no_order: "No order",
  closed: "Shop closed",
  not_visited: "Not visited",
};
export const BEAT_WEEKDAY_LABELS: Readonly<Record<BeatWeekday, string>> = {
  sat: "Saturday",
  sun: "Sunday",
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
};
/** JavaScript `getUTCDay()` order (0 = Sunday) of each beat weekday. */
export const BEAT_WEEKDAY_INDEX: Readonly<Record<BeatWeekday, number>> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export const BUSINESS_CUSTOMER_STATUSES = ["active", "on_hold", "closed"] as const;
export type BusinessCustomerStatus = (typeof BUSINESS_CUSTOMER_STATUSES)[number];
export const BUSINESS_CUSTOMER_STATUS_LABELS: Readonly<Record<BusinessCustomerStatus, string>> = {
  active: "Active",
  on_hold: "On hold",
  closed: "Closed",
};

/** What a company's buyer may do in the business portal (B2B-01, B2B-03). */
export const BUYER_ROLES = ["buyer", "approver", "finance"] as const;
export type BuyerRole = (typeof BUYER_ROLES)[number];
export const BUYER_ROLE_LABELS: Readonly<Record<BuyerRole, string>> = {
  buyer: "Places orders",
  approver: "Places and approves orders, sees accounts",
  finance: "Sees invoices, statements and payments",
};

// Business customers (B2B-01, 05, 08) -----------------------------------------------------------

/** B2B-08: the wholesale terms of a company. */
const termsShape = {
  /** Days from the invoice to its due date (the credit account's terms follow it). */
  paymentTermsDays: z.int().min(0).max(MAX_TERMS_DAYS).default(0),
  /** An order below this is refused (0 = none). */
  minOrderPaisa: nonNegativePaisaSchema.default(paisa(0)),
  /** Charged on each challan's invoice unless the order reaches the free-delivery amount. */
  deliveryChargePaisa: nonNegativePaisaSchema.default(paisa(0)),
  /** Orders from this amount go free (null = always charged). */
  freeDeliveryFromPaisa: nonNegativePaisaSchema.nullable().default(null),
  /** Days the company takes deliveries (empty = any day). */
  deliveryWeekdays: z
    .array(z.enum(BEAT_WEEKDAYS))
    .max(BEAT_WEEKDAYS.length)
    .refine((days) => new Set(days).size === days.length, { error: "A day is listed twice" })
    .default([]),
};

export const businessAddressSchema = z.strictObject({
  id: idSchema,
  label: textSchema(60),
  address: storeAddressSchema,
  contactName: textSchema(80).nullable().default(null),
  contactPhone: bdPhoneSchema.nullable().default(null),
  isDefault: z.boolean().default(false),
});

export const createBusinessCustomerBodySchema = z
  .strictObject({
    /** The customer record the company trades as: an existing one, or a new one made here. */
    customerId: idSchema.optional(),
    newCustomer: z
      .strictObject({ id: idSchema, name: textSchema(NAME_MAX), phone: bdPhoneSchema.nullable() })
      .optional(),
    legalName: textSchema(NAME_MAX),
    bin: binSchema.nullable().default(null),
    tin: tinSchema.nullable().default(null),
    tradeLicenceNo: textSchema(REF_MAX).nullable().default(null),
    tradeLicenceExpiresOn: businessDateSchema.nullable().default(null),
    /** The branch that serves the company (stock, challans, invoices). */
    branchId: idSchema,
    salesRepId: idSchema.nullable().default(null),
    priceListId: idSchema.nullable().default(null),
    ...termsShape,
    notes: textSchema(NOTE_MAX).nullable().default(null),
    addresses: z.array(businessAddressSchema).min(1).max(MAX_ADDRESSES),
  })
  .refine((body) => (body.customerId === undefined) !== (body.newCustomer === undefined), {
    error: "Give either an existing customer or a new one",
    path: ["customerId"],
  });

export const updateBusinessCustomerBodySchema = z
  .strictObject({
    legalName: textSchema(NAME_MAX).optional(),
    bin: binSchema.nullable().optional(),
    tin: tinSchema.nullable().optional(),
    tradeLicenceNo: textSchema(REF_MAX).nullable().optional(),
    tradeLicenceExpiresOn: businessDateSchema.nullable().optional(),
    branchId: idSchema.optional(),
    salesRepId: idSchema.nullable().optional(),
    priceListId: idSchema.nullable().optional(),
    paymentTermsDays: termsShape.paymentTermsDays.unwrap().optional(),
    minOrderPaisa: nonNegativePaisaSchema.optional(),
    deliveryChargePaisa: nonNegativePaisaSchema.optional(),
    freeDeliveryFromPaisa: nonNegativePaisaSchema.nullable().optional(),
    deliveryWeekdays: termsShape.deliveryWeekdays.unwrap().optional(),
    status: z.enum(BUSINESS_CUSTOMER_STATUSES).optional(),
    notes: textSchema(NOTE_MAX).nullable().optional(),
    addresses: z.array(businessAddressSchema).min(1).max(MAX_ADDRESSES).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const businessCustomerListQuerySchema = listQuerySchema({
  sort: ["legalName", "createdAt"],
  defaultSort: "legalName",
  filters: {
    status: z.enum(BUSINESS_CUSTOMER_STATUSES).optional(),
    branchId: idSchema.optional(),
    salesRepId: idSchema.optional(),
    priceListId: idSchema.optional(),
  },
});

export const businessBuyerBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(80),
  /** The buyer signs in to the portal with this number (a code by SMS). */
  phone: bdPhoneSchema,
  email: z.email().max(120).nullable().default(null),
  role: z.enum(BUYER_ROLES).default("buyer"),
});
export const updateBusinessBuyerBodySchema = z
  .strictObject({
    name: textSchema(80).optional(),
    email: z.email().max(120).nullable().optional(),
    role: z.enum(BUYER_ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export interface BusinessAddressDto {
  readonly id: string;
  readonly label: string;
  readonly address: StoreAddress;
  readonly contactName: string | null;
  readonly contactPhone: string | null;
  readonly isDefault: boolean;
}

export interface BusinessBuyerDto {
  readonly id: string;
  readonly name: string;
  readonly phone: string;
  readonly email: string | null;
  readonly role: BuyerRole;
  readonly isActive: boolean;
  readonly lastLoginAt: string | null;
}

export interface BusinessCustomerDto {
  readonly id: string;
  readonly customer: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly phone: string | null;
  };
  readonly legalName: string;
  readonly bin: string | null;
  readonly tin: string | null;
  readonly tradeLicenceNo: string | null;
  readonly tradeLicenceExpiresOn: string | null;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly salesRep: { readonly id: string; readonly name: string } | null;
  readonly priceList: { readonly id: string; readonly name: string } | null;
  readonly paymentTermsDays: number;
  readonly minOrderPaisa: number;
  readonly deliveryChargePaisa: number;
  readonly freeDeliveryFromPaisa: number | null;
  readonly deliveryWeekdays: readonly BeatWeekday[];
  readonly status: BusinessCustomerStatus;
  readonly notes: string | null;
  readonly addresses: readonly BusinessAddressDto[];
  readonly buyers: readonly BusinessBuyerDto[];
  /** The credit account (B2B-05), when one is open. */
  readonly credit: {
    readonly status: string;
    readonly limitPaisa: number;
    readonly balancePaisa: number;
    readonly availablePaisa: number;
    readonly allowsB2b: boolean;
  } | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// Price lists (B2B-02) ---------------------------------------------------------------------------

const priceItemSchema = z.strictObject({
  variantId: idSchema,
  /** 0 = from the first unit; higher rows are quantity breaks. */
  minQtyMilli: z.int().min(0).max(1_000_000_000).default(0),
  /** VAT included, like shelf prices. */
  pricePaisa: nonNegativePaisaSchema,
});

const priceItemsSchema = z
  .array(priceItemSchema)
  .max(MAX_PRICE_ITEMS)
  .refine(
    (items) =>
      new Set(items.map((item) => `${item.variantId}@${item.minQtyMilli}`)).size === items.length,
    { error: "A product has the same quantity break twice" },
  );

export const createPriceListBodySchema = z
  .strictObject({
    id: idSchema,
    name: textSchema(80),
    validFrom: businessDateSchema.nullable().default(null),
    validTo: businessDateSchema.nullable().default(null),
    notes: textSchema(NOTE_MAX).nullable().default(null),
    items: priceItemsSchema.default([]),
  })
  .refine((body) => !body.validFrom || !body.validTo || body.validTo >= body.validFrom, {
    error: "The list ends before it starts",
    path: ["validTo"],
  });

export const updatePriceListBodySchema = z
  .strictObject({
    name: textSchema(80).optional(),
    validFrom: businessDateSchema.nullable().optional(),
    validTo: businessDateSchema.nullable().optional(),
    notes: textSchema(NOTE_MAX).nullable().optional(),
    isActive: z.boolean().optional(),
    /** Replaces every price of the list. */
    items: priceItemsSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const priceListListQuerySchema = listQuerySchema({
  sort: ["name", "createdAt"],
  defaultSort: "name",
  filters: { active: z.stringbool().optional() },
});

export interface B2bPriceListItemDto {
  readonly variantId: string;
  readonly sku: string;
  readonly name: string;
  readonly minQtyMilli: number;
  readonly pricePaisa: number;
  /** Today's shelf price for comparison. */
  readonly shelfPricePaisa: number;
  /** The product's unit (quantity breaks are in it). Always set by the API. */
  readonly unitCode?: string;
  /** `weighed` goods allow fractional breaks. Always set by the API. */
  readonly saleType?: SaleType;
}

export interface B2bPriceListDto {
  readonly id: string;
  readonly name: string;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly isActive: boolean;
  readonly notes: string | null;
  readonly customerCount: number;
  readonly items: readonly B2bPriceListItemDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

// Quotes, sales orders, challans (B2B-03, 04, 07, 08) --------------------------------------------

const docLineSchema = z.strictObject({
  variantId: idSchema,
  qtyMilli: positiveMilliQtySchema,
  /**
   * A negotiated unit price (VAT included). Omitted = the customer's price today. Below that
   * price, a quote waits for `quote.approve`.
   */
  unitPricePaisa: nonNegativePaisaSchema.optional(),
  note: textSchema(200).optional(),
});

const docLinesSchema = z
  .array(docLineSchema)
  .min(1)
  .max(MAX_LINES)
  .refine((lines) => new Set(lines.map((line) => line.variantId)).size === lines.length, {
    error: "A product is listed twice",
  });

export const createQuoteBodySchema = z.strictObject({
  id: idSchema,
  customerId: idSchema,
  /** The last day the prices hold. */
  validUntil: businessDateSchema,
  addressId: idSchema.nullable().default(null),
  notes: textSchema(NOTE_MAX).nullable().default(null),
  lines: docLinesSchema,
});

export const updateQuoteBodySchema = z
  .strictObject({
    validUntil: businessDateSchema.optional(),
    addressId: idSchema.nullable().optional(),
    notes: textSchema(NOTE_MAX).nullable().optional(),
    lines: docLinesSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const QUOTE_ACTIONS = [
  "submit",
  "approve",
  "reject",
  "send",
  "accept",
  "decline",
  "cancel",
] as const;
export type QuoteAction = (typeof QUOTE_ACTIONS)[number];
export const quoteActionBodySchema = z.strictObject({
  reason: textSchema(NOTE_MAX).optional(),
});

export const quoteListQuerySchema = listQuerySchema({
  sort: ["createdAt", "validUntil", "totalPaisa"],
  defaultSort: "-createdAt",
  filters: {
    customerId: idSchema.optional(),
    branchId: idSchema.optional(),
    status: z.enum(QUOTE_STATUSES).optional(),
  },
});

export const convertQuoteBodySchema = z.strictObject({
  /** The new sales order's id (idempotent). */
  salesOrderId: idSchema,
  requestedDate: businessDateSchema.nullable().default(null),
  customerRef: textSchema(REF_MAX).nullable().default(null),
});

export const createSalesOrderBodySchema = z.strictObject({
  id: idSchema,
  customerId: idSchema,
  addressId: idSchema.nullable().default(null),
  /** The day the customer wants it. */
  requestedDate: businessDateSchema.nullable().default(null),
  /** The buyer's own PO number. */
  customerRef: textSchema(REF_MAX).nullable().default(null),
  notes: textSchema(NOTE_MAX).nullable().default(null),
  /** Confirm at once (else a draft). */
  confirm: z.boolean().default(false),
  lines: docLinesSchema,
});

export const updateSalesOrderBodySchema = z
  .strictObject({
    addressId: idSchema.nullable().optional(),
    requestedDate: businessDateSchema.nullable().optional(),
    customerRef: textSchema(REF_MAX).nullable().optional(),
    notes: textSchema(NOTE_MAX).nullable().optional(),
    lines: docLinesSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const SALES_ORDER_ACTIONS = ["confirm", "close", "cancel"] as const;
export type SalesOrderAction = (typeof SALES_ORDER_ACTIONS)[number];

export const salesOrderListQuerySchema = listQuerySchema({
  sort: ["createdAt", "requestedDate", "totalPaisa"],
  defaultSort: "-createdAt",
  filters: {
    customerId: idSchema.optional(),
    branchId: idSchema.optional(),
    status: z.enum(SALES_ORDER_STATUSES).optional(),
    salesRepId: idSchema.optional(),
    /** Confirmed or partly delivered: waiting for a challan. */
    open: z.stringbool().optional(),
  },
});

export const createChallanBodySchema = z.strictObject({
  id: idSchema,
  salesOrderId: idSchema,
  /** What goes on this truck; the rest stays open on the order. */
  lines: z
    .array(z.strictObject({ variantId: idSchema, qtyMilli: positiveMilliQtySchema }))
    .min(1)
    .max(MAX_LINES)
    .refine((lines) => new Set(lines.map((line) => line.variantId)).size === lines.length, {
      error: "A product is listed twice",
    }),
  addressId: idSchema.nullable().default(null),
  vehicleNo: textSchema(30).nullable().default(null),
  driverName: textSchema(80).nullable().default(null),
  driverPhone: bdPhoneSchema.nullable().default(null),
  notes: textSchema(NOTE_MAX).nullable().default(null),
});

export const deliverChallanBodySchema = z.strictObject({
  receivedBy: textSchema(80),
  note: textSchema(NOTE_MAX).optional(),
  location: geoPointSchema.optional(),
});

export const challanListQuerySchema = listQuerySchema({
  sort: ["issuedAt"],
  defaultSort: "-issuedAt",
  filters: {
    customerId: idSchema.optional(),
    branchId: idSchema.optional(),
    salesOrderId: idSchema.optional(),
    status: z.enum(CHALLAN_STATUSES).optional(),
  },
});

export interface B2bDocLineDto {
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
  /** The customer's price when priced (price list, tier or shelf). */
  readonly listUnitPricePaisa: number;
  /** The agreed price (VAT included). */
  readonly unitPricePaisa: number;
  readonly lineTotalPaisa: number;
  readonly vatRateBp: number;
  readonly note: string | null;
}

export interface QuoteDto {
  readonly id: string;
  readonly number: string;
  readonly status: QuoteStatus;
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly address: BusinessAddressDto | null;
  readonly validUntil: string;
  readonly notes: string | null;
  readonly lines: readonly B2bDocLineDto[];
  readonly subtotalPaisa: number;
  /** Below the customer's prices in all (what needs approval). */
  readonly belowListPaisa: number;
  readonly totalPaisa: number;
  readonly needsApproval: boolean;
  readonly approvedBy: { readonly id: string; readonly name: string } | null;
  readonly rejectedReason: string | null;
  readonly salesOrder: { readonly id: string; readonly number: string } | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SalesOrderLineDto extends B2bDocLineDto {
  readonly deliveredMilli: number;
  readonly openMilli: number;
}

export interface SalesOrderDto {
  readonly id: string;
  readonly number: string;
  readonly status: SalesOrderStatus;
  readonly source: "staff" | "portal" | "field" | "quote";
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly address: BusinessAddressDto | null;
  readonly requestedDate: string | null;
  readonly customerRef: string | null;
  readonly notes: string | null;
  readonly quote: { readonly id: string; readonly number: string } | null;
  readonly lines: readonly SalesOrderLineDto[];
  readonly subtotalPaisa: number;
  readonly totalPaisa: number;
  readonly deliveredPaisa: number;
  readonly challans: readonly {
    readonly id: string;
    readonly number: string;
    readonly status: ChallanStatus;
    readonly invoiceNo: string | null;
    readonly totalPaisa: number;
    readonly issuedAt: string;
  }[];
  readonly salesRep: { readonly id: string; readonly name: string } | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly confirmedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ChallanDto {
  readonly id: string;
  readonly number: string;
  readonly status: ChallanStatus;
  readonly salesOrder: {
    readonly id: string;
    readonly number: string;
    readonly customerRef: string | null;
  };
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly legalName: string;
  readonly bin: string | null;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly address: BusinessAddressDto | null;
  readonly lines: readonly {
    readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
    readonly qtyMilli: number;
    readonly unitPricePaisa: number;
    readonly lineTotalPaisa: number;
  }[];
  /** The tax invoice (Mushak-6.3) raised with the challan. */
  readonly sale: {
    readonly id: string;
    readonly invoiceNo: string;
    readonly totalPaisa: number;
    readonly dueDate: string | null;
  } | null;
  readonly deliveryChargePaisa: number;
  readonly vehicleNo: string | null;
  readonly driverName: string | null;
  readonly driverPhone: string | null;
  readonly notes: string | null;
  readonly issuedBy: { readonly id: string; readonly name: string } | null;
  readonly issuedAt: string;
  readonly deliveredAt: string | null;
  readonly receivedBy: string | null;
  readonly deliveredLocation: GeoPoint | null;
}

// Business portal (B2B-03, 07) -------------------------------------------------------------------

export const portalCatalogQuerySchema = listQuerySchema({
  sort: ["name"],
  defaultSort: "name",
  filters: { categoryId: idSchema.optional() },
});

export interface BusinessPortalItemDto {
  readonly variantId: string;
  readonly sku: string;
  readonly barcode: string | null;
  readonly name: string;
  readonly productName: string;
  readonly unitCode: string;
  /** The company's price for one unit (price list, tier or shelf), VAT included. */
  readonly unitPricePaisa: number;
  readonly shelfPricePaisa: number;
  /** Quantity breaks of the company's price list. */
  readonly breaks: readonly { readonly minQtyMilli: number; readonly pricePaisa: number }[];
  readonly inStock: boolean;
}

/** B2B-03: quick order by SKU or barcode, typed or from an uploaded sheet. */
export const portalOrderBodySchema = z.strictObject({
  id: idSchema,
  addressId: idSchema.nullable().default(null),
  requestedDate: businessDateSchema.nullable().default(null),
  customerRef: textSchema(REF_MAX).nullable().default(null),
  notes: textSchema(NOTE_MAX).nullable().default(null),
  lines: z
    .array(z.strictObject({ code: textSchema(40), qtyMilli: positiveMilliQtySchema }))
    .min(1)
    .max(MAX_LINES),
});

/** B2B-03: an order sheet as CSV text (`sku,qty` per line; a header row is skipped). */
export const portalSheetBodySchema = z.strictObject({ csv: z.string().min(1).max(200_000) });

export interface PortalSheetResultDto {
  readonly lines: readonly {
    readonly code: string;
    readonly qtyMilli: number;
    readonly item: BusinessPortalItemDto;
  }[];
  readonly problems: readonly {
    readonly row: number;
    readonly code: string;
    readonly message: string;
  }[];
}

export interface PortalMeDto {
  readonly buyer: { readonly id: string; readonly name: string; readonly role: BuyerRole };
  readonly company: BusinessCustomerDto;
}

// Field sales and beats (B2B-06) -----------------------------------------------------------------

export const beatBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(80),
  branchId: idSchema,
  salesRepId: idSchema,
  weekdays: z
    .array(z.enum(BEAT_WEEKDAYS))
    .min(1)
    .max(BEAT_WEEKDAYS.length)
    .refine((days) => new Set(days).size === days.length, { error: "A day is listed twice" }),
  /** Customers in visiting order. */
  customerIds: z
    .array(idSchema)
    .max(MAX_BEAT_CUSTOMERS)
    .refine((ids) => new Set(ids).size === ids.length, { error: "A customer is listed twice" }),
  isActive: z.boolean().default(true),
});
export const updateBeatBodySchema = beatBodySchema.omit({ id: true }).partial();

export const beatListQuerySchema = listQuerySchema({
  sort: ["name"],
  defaultSort: "name",
  filters: {
    branchId: idSchema.optional(),
    salesRepId: idSchema.optional(),
    weekday: z.enum(BEAT_WEEKDAYS).optional(),
  },
});

export const visitBodySchema = z
  .strictObject({
    id: idSchema,
    customerId: idSchema,
    beatId: idSchema.nullable().default(null),
    outcome: z.enum(VISIT_OUTCOMES),
    /** Where the rep was when the visit was recorded (from the phone). */
    location: geoPointSchema.nullable().default(null),
    note: textSchema(NOTE_MAX).nullable().default(null),
    /** The order taken (outcome order). */
    salesOrderId: idSchema.nullable().default(null),
    /** The collection receipt (outcome collection). */
    paymentId: idSchema.nullable().default(null),
  })
  .refine((body) => body.outcome !== "order" || body.salesOrderId !== null, {
    error: "Link the order taken",
    path: ["salesOrderId"],
  })
  .refine((body) => body.outcome !== "collection" || body.paymentId !== null, {
    error: "Link the money collected",
    path: ["paymentId"],
  });

export const visitListQuerySchema = listQuerySchema({
  sort: ["visitedAt"],
  defaultSort: "-visitedAt",
  filters: {
    salesRepId: idSchema.optional(),
    customerId: idSchema.optional(),
    beatId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
});

export interface BeatDto {
  readonly id: string;
  readonly name: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly salesRep: { readonly id: string; readonly name: string };
  readonly weekdays: readonly BeatWeekday[];
  readonly isActive: boolean;
  readonly customers: readonly {
    readonly position: number;
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly legalName: string | null;
    readonly address: StoreAddress | null;
  }[];
}

export interface VisitDto {
  readonly id: string;
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly beat: { readonly id: string; readonly name: string } | null;
  readonly salesRep: { readonly id: string; readonly name: string };
  readonly outcome: VisitOutcome;
  readonly location: GeoPoint | null;
  /** Metres from the customer's pinned address, when both are known. */
  readonly distanceM: number | null;
  readonly note: string | null;
  readonly salesOrder: {
    readonly id: string;
    readonly number: string;
    readonly totalPaisa: number;
  } | null;
  readonly payment: {
    readonly id: string;
    readonly number: string;
    readonly amountPaisa: number;
  } | null;
  readonly businessDate: string;
  readonly visitedAt: string;
}

/** The rep's day (B2B-06): today's beats, each customer with what is due and the last visit. */
export interface FieldDayDto {
  readonly date: string;
  readonly weekday: BeatWeekday;
  readonly beats: readonly {
    readonly id: string;
    readonly name: string;
    readonly stops: readonly {
      readonly position: number;
      readonly customer: {
        readonly id: string;
        readonly code: string;
        readonly name: string;
        readonly phone: string | null;
      };
      readonly address: StoreAddress | null;
      readonly outstandingPaisa: number;
      readonly overduePaisa: number;
      readonly lastVisit: { readonly at: string; readonly outcome: VisitOutcome } | null;
      readonly visitedToday: boolean;
    }[];
  }[];
}
