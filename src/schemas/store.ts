/**
 * The storefront (ONL-01…04, ONL-11, PRC-07; task 5.4): what a shopper sees and sends. Every
 * price and total is worked out by the API with the shared pricing engine (channel `online`);
 * the client sends only what was chosen.
 */
import { z } from "zod";
import type { OrderOnlinePaymentDto } from "./online-payments";
import type { RiderLocationDto } from "./orders";
import { BD_DISTRICTS, BD_DIVISION_NAMES, divisionOfDistrict } from "../bd-address";
import { geoPointSchema, type GeoPolygon } from "../geo";
import type { SaleType } from "./catalog";
import type { PointsEntryType } from "./customers";
import {
  bdMobileSchema,
  businessDateSchema,
  idSchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import {
  ORDER_FULFILMENTS,
  ORDER_PAYMENT_METHODS,
  SUBSTITUTION_PREFERENCES,
  DELIVERY_SPEEDS,
  type DeliverySpeed,
  type SubstitutionPreference,
  type OrderFulfilment,
  type OrderPaymentMethod,
  type OrderStatus,
} from "./orders";
import {
  STAFF_ORDER_SOURCES,
  STORE_PRODUCT_SORTS,
  type CHECKOUT_PROBLEMS,
  type STORE_HOME_SECTIONS,
  type STORE_STOCK_STATES,
} from "../constants/store";
export {
  CHECKOUT_PROBLEMS,
  STAFF_ORDER_SOURCES,
  STORE_HOME_SECTIONS,
  STORE_HOME_SECTION_TITLES,
  STORE_PRODUCT_SORTS,
  STORE_STOCK_STATES,
} from "../constants/store";
export type StoreStockState = (typeof STORE_STOCK_STATES)[number];

export const storeBranchQuerySchema = z.strictObject({ branchId: idSchema });

export const storeProductListQuerySchema = z.strictObject({
  branchId: idSchema,
  categoryId: idSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(STORE_PRODUCT_SORTS).default("name"),
  /** APP-02 (D-262): only products on offer (an online promotion now, or a price below MRP). */
  onOffer: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});

/** APP-02 (D-262): the offers screen. */
export const storeOffersQuerySchema = z.strictObject({ branchId: idSchema });

export interface StoreOfferDto {
  readonly promotionId: string;
  readonly name: string;
  readonly description: string | null;
  /** The last moment it runs, or null when it has no end. */
  readonly endsAt: string | null;
  /** A few products it applies to (at most 8), for the offer's card. */
  readonly products: readonly StoreProductCardDto[];
}

export const storeProductParamSchema = z.strictObject({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/, { error: "Unknown product" }),
});

export const storeZoneMatchQuerySchema = z
  .strictObject({
    area: z.string().trim().min(1).max(100).optional(),
    /** ONL-35: the upazila/thana, matched against zone area names when the area is not. */
    upazila: z.string().trim().min(1).max(80).optional(),
    postcode: z
      .string()
      .regex(/^\d{4}$/, { error: "A postcode has 4 digits" })
      .optional(),
    /** INT-11 (D-171): the map pin; a zone drawn on the map that holds it wins. */
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  })
  .refine((query) => (query.lat === undefined) === (query.lng === undefined), {
    error: "Give both lat and lng",
    path: ["lat"],
  })
  .refine(
    (query) =>
      query.area !== undefined ||
      query.upazila !== undefined ||
      query.postcode !== undefined ||
      query.lat !== undefined,
    { error: "Give an area, an upazila, a postcode or a map pin" },
  );

export const storeSlotQuerySchema = z.strictObject({
  branchId: idSchema,
  /** First day shown (default today); seven days from it. */
  from: businessDateSchema.optional(),
});

export interface StoreBranchDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly address: string | null;
  readonly phone: string | null;
  readonly pickup: boolean;
  readonly zones: number;
  /** ONL-18: a courier ships for this branch (set up and chosen). Always set by the API. */
  readonly courier?: boolean;
  /** The courier fee inside / outside the home district, when `courier`. Always set by the API. */
  readonly courierFeeInsidePaisa?: number;
  readonly courierFeeOutsidePaisa?: number;
  readonly courierHomeDistrict?: string | null;
}

/** MKT-01: a membership level, for the shop's membership page (`GET /store/tiers`). */
export interface StoreTierDto {
  readonly name: string;
  readonly rank: number;
  readonly minSpendPaisa: number;
  readonly earnMultiplierBp: number;
  readonly benefits: string | null;
}

export interface StoreZoneDto {
  readonly id: string;
  readonly branchId: string;
  readonly name: string;
  readonly areas: readonly string[];
  readonly postcodes: readonly string[];
  readonly feePaisa: number;
  readonly minOrderPaisa: number;
  /** ONL-21: express delivery (fee + surcharge, within the minutes). Always set by the API. */
  readonly express?: { readonly surchargePaisa: number; readonly minutes: number } | null;
  /** ONL-21. Always set by the API. */
  readonly nextDay?: boolean;
  /** INT-11 (D-171). Always set by the API. */
  readonly polygon?: GeoPolygon | null;
}

export interface StoreSlotDto {
  readonly slotId: string;
  readonly date: string;
  /** `HH:MM`, Asia/Dhaka. */
  readonly startTime: string;
  readonly endTime: string;
  readonly remaining: number;
  /** When orders for it close (ISO-8601). */
  readonly closesAt: string;
}

export interface StoreCategoryDto {
  readonly id: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly imageUrl: string | null;
  /** Products shown online in it and its sub-categories. */
  readonly productCount: number;
}

export interface StoreStockDto {
  readonly state: StoreStockState;
  /** Only when a few are left (`low`), so the page can say "only N left". */
  readonly availableMilli: number | null;
}

export interface StoreVariantDto {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly unitCode: string;
  readonly saleType: "piece" | "weight" | "volume";
  /** The branch's shelf price, VAT inclusive (before promotions). */
  readonly pricePaisa: number;
  readonly mrpPaisa: number | null;
  readonly stock: StoreStockDto;
  /** Why it cannot be bought here (tobacco rules); null when it can. */
  readonly blockedReason: string | null;
}

export interface StoreProductCardDto {
  readonly productId: string;
  readonly slug: string;
  readonly name: string;
  readonly imageUrl: string | null;
  readonly variantCount: number;
  /** The default SKU. */
  readonly variant: StoreVariantDto;
  /** Names of promotions on it now. */
  readonly offers: readonly string[];
}

export interface StoreProductDto {
  readonly productId: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly category: { readonly id: string; readonly name: string };
  readonly brand: { readonly id: string; readonly name: string } | null;
  readonly images: readonly string[];
  readonly variants: readonly StoreVariantDto[];
  readonly offers: readonly string[];
}

// ---------------------------------------------------------------------------------------------
// Cart and checkout (signed-in customers)

export const cartLinesSchema = z
  .array(
    z.strictObject({
      variantId: idSchema,
      qtyMilli: positiveMilliQtySchema,
      /** ONL-19: this product's own substitution choice (else the order's). */
      substitution: z.enum(SUBSTITUTION_PREFERENCES).optional(),
    }),
  )
  .max(100)
  .refine((lines) => new Set(lines.map((line) => line.variantId)).size === lines.length, {
    error: "A product is listed twice",
  });

/** Replaces the cart (the web sends its guest cart here after sign-in). */
export const putCartBodySchema = z.strictObject({
  branchId: idSchema,
  lines: cartLinesSchema,
});

/**
 * ONL-35: where to deliver — division → district → upazila/thana → union/area → postcode, with a
 * landmark. `line` is the house, road or village; `area` the union, ward or area. Division,
 * district and upazila are optional for older clients; a district must be in its division.
 */
export const storeAddressSchema = z
  .strictObject({
    line: textSchema(200),
    area: textSchema(100),
    upazila: textSchema(80).optional(),
    district: z
      .enum(BD_DISTRICTS as [string, ...string[]], { error: "Choose a district" })
      .optional(),
    division: z.enum(BD_DIVISION_NAMES, { error: "Choose a division" }).optional(),
    postcode: z
      .string()
      .regex(/^\d{4}$/, { error: "A postcode has 4 digits" })
      .optional(),
    landmark: textSchema(100).optional(),
    /** INT-11 (D-171): the pin from the map (autocomplete or "use my location"). */
    location: geoPointSchema.optional(),
  })
  .refine(
    (address) =>
      !address.district ||
      !address.division ||
      divisionOfDistrict(address.district) === address.division,
    { error: "This district is not in that division", path: ["district"] },
  );
export type StoreAddress = z.infer<typeof storeAddressSchema>;

const checkoutShape = {
  branchId: idSchema,
  fulfilment: z.enum(ORDER_FULFILMENTS),
  address: storeAddressSchema.optional(),
  /** APP-03 (D-260): one of the customer's saved addresses instead of `address`. */
  addressId: idSchema.optional(),
  slotId: idSchema.optional(),
  slotDate: businessDateSchema.optional(),
  paymentMethod: z.enum(ORDER_PAYMENT_METHODS).default("cod"),
  couponCodes: z.array(z.string().trim().min(1).max(40)).max(5).default([]),
  /** ONL-11: points to redeem (multiples of the loyalty step). */
  pointsToRedeem: z.int().min(0).max(10_000_000).default(0),
  note: textSchema(300).optional(),
  contactName: textSchema(80).optional(),
  /** ONL-19: what to do when a product is out at picking. */
  substitutionPreference: z.enum(SUBSTITUTION_PREFERENCES).default("call_me"),
  /** ONL-21: a slot (scheduled), express, or next day. Pickup ignores it. */
  speed: z.enum(DELIVERY_SPEEDS).default("scheduled"),
};

const checkoutRefine = (body: {
  fulfilment: OrderFulfilment;
  address?: unknown;
  addressId?: unknown;
  slotId?: unknown;
  slotDate?: unknown;
  speed?: DeliverySpeed;
}) =>
  (body.fulfilment === "pickup" || body.address !== undefined || body.addressId !== undefined) &&
  !(body.address !== undefined && body.addressId !== undefined) &&
  (body.slotId === undefined) === (body.slotDate === undefined) &&
  // Express and next-day deliveries take no slot.
  (body.speed === undefined || body.speed === "scheduled" || body.slotId === undefined);

const CHECKOUT_ERROR = {
  error: "Delivery needs an address (or a saved one, not both), and a slot needs its date",
  path: ["address"],
};

export const checkoutQuoteBodySchema = z
  .strictObject(checkoutShape)
  .refine(checkoutRefine, CHECKOUT_ERROR);

export const checkoutBodySchema = z
  .strictObject({ id: idSchema, ...checkoutShape })
  .refine(checkoutRefine, CHECKOUT_ERROR);

/** APP-03 (D-260): a saved delivery address (label: Home, Work or the customer's own word). */
export const storeSavedAddressBodySchema = z.strictObject({
  id: idSchema,
  label: textSchema(40),
  isDefault: z.boolean().default(false),
  address: storeAddressSchema,
});
export type StoreSavedAddressBody = z.input<typeof storeSavedAddressBodySchema>;

export const updateStoreSavedAddressBodySchema = z
  .strictObject({
    label: textSchema(40).optional(),
    isDefault: z.boolean().optional(),
    address: storeAddressSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export interface StoreSavedAddressDto {
  readonly id: string;
  readonly label: string;
  readonly isDefault: boolean;
  readonly address: StoreAddress;
}

export interface StoreCartLineDto {
  readonly variantId: string;
  /** For the app (10.4): the product's page and how a quantity steps. Always set by the API. */
  readonly productId?: string;
  readonly slug?: string;
  readonly saleType?: SaleType;
  readonly productName: string;
  readonly variantName: string;
  readonly unitCode: string;
  readonly imageUrl: string | null;
  readonly qtyMilli: number;
  readonly unitPricePaisa: number;
  readonly lineTotalPaisa: number;
  readonly stock: StoreStockDto;
  /** False when it is out of stock, not sold online, or blocked here. */
  readonly available: boolean;
  /** ONL-19: the line's own choice, if any. Always set by the API. */
  readonly substitution?: SubstitutionPreference | null;
}

export interface StoreCartDto {
  readonly branchId: string | null;
  readonly lines: readonly StoreCartLineDto[];
  /** Shelf prices × quantities (promotions show in the quote). */
  readonly subtotalPaisa: number;
  readonly updatedAt: string | null;
}
export type CheckoutProblem = (typeof CHECKOUT_PROBLEMS)[number];

export interface StoreQuoteLineDto {
  readonly variantId: string;
  readonly name: string;
  readonly qtyMilli: number;
  readonly unitPricePaisa: number;
  readonly grossPaisa: number;
  readonly discountPaisa: number;
  readonly netPaisa: number;
}

export interface StoreQuoteDto {
  readonly branchId: string;
  readonly lines: readonly StoreQuoteLineDto[];
  readonly zone: StoreZoneDto | null;
  readonly slot: StoreSlotDto | null;
  readonly subtotalPaisa: number;
  readonly discountPaisa: number;
  readonly deliveryFeePaisa: number;
  readonly pointsRedeemed: number;
  readonly pointsValuePaisa: number;
  readonly vatPaisa: number;
  /** What the customer pays on delivery (or on credit). */
  readonly totalPaisa: number;
  readonly savings: { readonly promotionPaisa: number; readonly couponPaisa: number };
  readonly pointsEarned: number;
  /** ONL-21 / ONL-20. Always set by the API. */
  readonly speed?: DeliverySpeed;
  readonly etaAt?: string | null;
  /** VAT-22: the VAT inside the delivery fee. Always set by the API. */
  readonly deliveryVatPaisa?: number;
  /** VAT-22: the delivery charge\'s VAT rate. Always set by the API. */
  readonly deliveryVatRateBp?: number;
  readonly problems: readonly {
    readonly code: CheckoutProblem;
    readonly message: string;
    readonly variantId?: string;
  }[];
  readonly canPlace: boolean;
}

export interface StoreOrderDto {
  readonly id: string;
  readonly number: string;
  readonly status: OrderStatus;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly fulfilment: OrderFulfilment;
  readonly paymentMethod: OrderPaymentMethod;
  /** ONL-14 (D-170): set for orders paid online, else null. Always set by the API. */
  readonly onlinePayment?: OrderOnlinePaymentDto | null;
  readonly address: StoreAddress | null;
  readonly slotDate: string | null;
  readonly slot: { readonly startTime: string; readonly endTime: string } | null;
  readonly items: readonly {
    /** ONL-24 (D-207): the order line, for "Report a problem". Always set by the API. */
    readonly id?: string;
    readonly variantId: string;
    readonly name: string;
    readonly qtyMilli: number;
    readonly unitPricePaisa: number;
    readonly lineTotalPaisa: number;
    /** ONL-19. Always set by the API. */
    readonly substitution?: SubstitutionPreference;
    /** ONL-07: what was sent instead (null when not substituted). Always set by the API. */
    readonly substitute?: { readonly variantId: string; readonly name: string } | null;
    /** ONL-24: units delivered (null until the order is delivered). Always set by the API. */
    readonly deliveredQtyMilli?: number | null;
    /**
     * ONL-24: units that can still be reported — delivered, not in a report that is open or
     * approved, and within this line's window (0 once it has passed). Always set by the API.
     */
    readonly reportableQtyMilli?: number;
    /** ONL-24: fresh goods: the shorter window (`problemWindow.freshEndsAt`). Always set by the API. */
    readonly fresh?: boolean;
  }[];
  /** ONL-19. Always set by the API. */
  readonly substitutionPreference?: SubstitutionPreference;
  /** ONL-21 / ONL-20. Always set by the API. */
  readonly speed?: DeliverySpeed;
  readonly etaAt?: string | null;
  /** VAT-22: the VAT inside the delivery fee (the sale's once packed). Always set by the API. */
  readonly deliveryVatPaisa?: number;
  /** VAT-22: the delivery charge\'s VAT rate. Always set by the API. */
  readonly deliveryVatRateBp?: number;
  readonly subtotalPaisa: number;
  readonly discountPaisa: number;
  readonly deliveryFeePaisa: number;
  readonly pointsValuePaisa: number;
  readonly totalPaisa: number;
  readonly note: string | null;
  readonly placedAt: string;
  /** ONL-15 (D-172): while out with our rider; location only when shared and fresh. */
  readonly rider?: { readonly name: string; readonly location: RiderLocationDto | null } | null;
  /** ONL-15: the public tracking page of this order. */
  readonly trackingUrl?: string | null;
  /** ONL-17: the scheduled or recurring order that placed it. */
  readonly scheduleId?: string | null;
  /**
   * ONL-24 (D-207): until when a problem can be reported — `endsAt` for most lines, the earlier
   * `freshEndsAt` for fresh ones; null until delivered. Always set by the API.
   */
  readonly problemWindow?: { readonly endsAt: string; readonly freshEndsAt: string } | null;
  /** ONL-24: when the order was delivered (null until then). Always set by the API. */
  readonly deliveredAt?: string | null;
}

export const createStaffOrderBodySchema = z
  .strictObject({
    id: idSchema,
    ...checkoutShape,
    source: z.enum(STAFF_ORDER_SOURCES),
    /** A known customer, or the caller's phone and name (a new customer is made). */
    customerId: idSchema.optional(),
    /** D-276: the name may be left out; the number is enough to find the customer again. */
    customer: z
      .strictObject({ phone: bdMobileSchema, name: textSchema(80).nullable().default(null) })
      .optional(),
    /** ONL-26 (D-208): the WhatsApp conversation the order was taken from (source `whatsapp`). */
    conversationId: idSchema.optional(),
    lines: cartLinesSchema.refine((lines) => lines.length > 0, {
      error: "Add at least one product",
    }),
  })
  .refine(checkoutRefine, CHECKOUT_ERROR)
  .refine((body) => (body.customerId === undefined) !== (body.customer === undefined), {
    error: "Choose a customer or give the caller's phone",
    path: ["customer"],
  })
  .refine((body) => body.conversationId === undefined || body.source === "whatsapp", {
    error: "An order from a WhatsApp conversation has the source WhatsApp",
    path: ["source"],
  });

export const storeOrderListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

/**
 * APP-08 (D-264): what changed in a branch's online catalogue since the app's cursor — prices,
 * MRP, stock state, online visibility — so a cached catalogue stays fresh on little data.
 */
export const storeCatalogChangesQuerySchema = z.strictObject({
  branchId: idSchema,
  /** The `nextCursor` of the last answer; 0 = the app has nothing cached. */
  since: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});

export interface StoreCatalogChangesDto {
  /** Throw the cache away and load the catalogue again (no cursor, or a catalogue-wide change). */
  readonly fullResync: boolean;
  /** Variants whose card changed, with their product. */
  readonly variants: readonly { readonly productId: string; readonly variant: StoreVariantDto }[];
  /** Variants no longer sold online at the branch: drop them. */
  readonly removed: readonly string[];
  readonly nextCursor: number;
  /** More changes wait: ask again at once with `nextCursor`. */
  readonly hasMore: boolean;
}

/** APP-01 (D-263): the customer names themselves (OTP sign-up gives "Customer 0945"). */
export const updateStoreAccountBodySchema = z.strictObject({ name: textSchema(80) });

/** APP-05 (D-261): the customer's own points history, newest first. */
export const storePointsQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export interface StorePointsEntryDto {
  readonly id: string;
  /** earn, redeem, expire, adjust, reverse… (the ledger's own kinds). */
  readonly kind: PointsEntryType;
  /** Signed: earned points are positive, redeemed and expired negative. */
  readonly points: number;
  readonly balanceAfter: number;
  readonly date: string;
  /** Earned lots: the first day they can no longer be used. */
  readonly expiresOn: string | null;
  /** The bill or online order behind the entry, by its number, when there is one. */
  readonly source: { readonly type: "sale" | "order" | "return"; readonly number: string } | null;
}

/** ONL-34: what the storefront shows about the business and its published terms. */
export interface StoreLegalDto {
  readonly legalName: string | null;
  readonly tradeLicenceNo: string | null;
  readonly vatRegistered: boolean;
  /** VAT registration number (BIN), when registered. */
  readonly bin: string | null;
  readonly tin: string | null;
  /** Digital Business Identity (DBID) for online sellers. */
  readonly dbid: string | null;
  readonly refundPolicy: string;
  readonly returnPolicy: string;
  readonly deliveryTerms: string;
}

// ---------------------------------------------------------------------------------------------
// ONL-16 (D-172): recommendations

export const storeRecommendationQuerySchema = z.strictObject({
  branchId: idSchema,
  /** "Frequently bought together" for this product. */
  productId: idSchema,
});
export type StoreHomeSectionKey = (typeof STORE_HOME_SECTIONS)[number];

export interface StoreHomeSectionDto {
  readonly key: StoreHomeSectionKey;
  readonly title: string;
  readonly products: readonly StoreProductCardDto[];
}

/** The storefront home: personalised sections first for a signed-in customer. */
export interface StoreHomeDto {
  readonly branchId: string;
  readonly personalised: boolean;
  readonly sections: readonly StoreHomeSectionDto[];
}
