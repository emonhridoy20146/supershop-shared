/**
 * Promotions, coupons, quantity price tiers, government maximum prices and per-customer purchase
 * limits (PRC-03…08, 10, 13…15, 17…20; docs/07-business-rules.md §3–§4). The pricing engine
 * (`src/pricing/`) applies what these schemas describe; the API stores a promotion's `config`
 * (which carries its `type`) as JSON and checks infant-formula targets (PRC-18) against the catalog.
 */
import { z } from "zod";
import { paisa } from "../money";
import { PAYMENT_METHODS, SALE_CHANNELS } from "../pricing/constants";
import type { PriceSource } from "../pricing/types";
import {
  basisPointsSchema,
  businessDateSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  instantSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  positiveMilliQtySchema,
  positivePaisaSchema,
  textSchema,
} from "./common";

export const PROMOTION_TYPES = [
  "percent",
  "amount",
  "fixed_price",
  "buy_x_get_y",
  "multi_buy",
  "bill_discount",
  "bundle_price",
  "mix_and_match",
] as const;
export type PromotionType = (typeof PROMOTION_TYPES)[number];

export const PROMOTION_TYPE_LABELS: Readonly<Record<PromotionType, string>> = {
  percent: "Percentage off",
  amount: "Amount off each unit",
  fixed_price: "Special price",
  buy_x_get_y: "Buy X get Y",
  multi_buy: "Buy N for a set price",
  bill_discount: "Bill discount",
  bundle_price: "Bundle price",
  mix_and_match: "Mix and match",
};

/** Promotion types that price one line on its own. */
export const LINE_PROMOTION_TYPES = ["percent", "amount", "fixed_price"] as const;
/** Promotion types that combine units across lines. */
export const GROUP_PROMOTION_TYPES = [
  "buy_x_get_y",
  "multi_buy",
  "bundle_price",
  "mix_and_match",
] as const;

export const PROMOTION_TARGET_TYPES = ["variant", "product", "category", "brand"] as const;
export type PromotionTargetType = (typeof PROMOTION_TARGET_TYPES)[number];

/** Who pays for a promotion (PRC-15, PRC-19). */
export const PROMOTION_FUNDING_SOURCES = ["shop", "supplier", "brand", "mfs", "bank"] as const;
export type PromotionFundingSource = (typeof PROMOTION_FUNDING_SOURCES)[number];

export const MAX_PROMOTION_TARGETS = 500;

// ---------------------------------------------------------------------------------------------
// Building blocks

export const promotionTargetSchema = z.strictObject({
  type: z.enum(PROMOTION_TARGET_TYPES),
  id: idSchema,
});
export type PromotionTarget = z.output<typeof promotionTargetSchema>;

const targetListSchema = z
  .array(promotionTargetSchema)
  .max(MAX_PROMOTION_TARGETS)
  .refine((targets) => new Set(targets.map((t) => `${t.type}:${t.id}`)).size === targets.length, {
    error: "A target is listed twice",
  });

const maxApplicationsSchema = z.int().min(1).max(1000).nullable().default(null);

/** `HH:MM`, 24-hour clock, Asia/Dhaka. */
export const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Use a 24-hour time such as 17:30" });

/**
 * Happy hours and day-of-week offers. Days are ISO weekdays (1 = Monday … 7 = Sunday) in
 * Asia/Dhaka; a window whose end is earlier than its start runs past midnight into the next day.
 */
export const promotionScheduleSchema = z.strictObject({
  daysOfWeek: z
    .array(z.int().min(1).max(7))
    .min(1)
    .max(7)
    .refine((days) => new Set(days).size === days.length, { error: "A day is listed twice" }),
  windows: z
    .array(
      z
        .strictObject({ from: timeOfDaySchema, to: timeOfDaySchema })
        .refine((window) => window.from !== window.to, {
          error: "The window must end at a different time than it starts",
          path: ["to"],
        }),
    )
    .max(6)
    .default([]),
});
export type PromotionSchedule = z.output<typeof promotionScheduleSchema>;

export const campaignCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{1,39}$/, {
    error: "Use 2–40 letters, digits, dashes or underscores",
  });

/** Tender promotions (PRC-14): the discount needs a payment of one of these kinds. */
export const promotionTenderSchema = z
  .strictObject({
    methods: z
      .array(z.enum(PAYMENT_METHODS))
      .min(1)
      .refine((methods) => new Set(methods).size === methods.length, {
        error: "A method is listed twice",
      }),
    /** Card BIN prefixes (first 4–8 digits) for bank-card offers; empty = any card. */
    cardBinPrefixes: z
      .array(z.string().regex(/^\d{4,8}$/, { error: "Use the first 4 to 8 card digits" }))
      .max(500)
      .default([]),
    /** Wallet campaign codes entered with the payment; empty = none needed. */
    campaignCodes: z.array(campaignCodeSchema).max(50).default([]),
    /** The matching payment must be at least this much. */
    minTenderPaisa: nonNegativePaisaSchema.default(paisa(0)),
  })
  .refine((tender) => tender.cardBinPrefixes.length === 0 || tender.methods.includes("card"), {
    error: "Card BIN prefixes need the card method",
    path: ["cardBinPrefixes"],
  });
export type PromotionTender = z.output<typeof promotionTenderSchema>;

/** PRC-19: who funds the discount and the share they pay back (claimed from them). */
export const promotionFundingSchema = z
  .strictObject({
    source: z.enum(PROMOTION_FUNDING_SOURCES),
    /** The supplier, brand owner, bank or MFS provider that funds it (null for the shop). */
    funderId: idSchema.nullable().default(null),
    /** Share of every discount the funder pays (basis points). */
    shareBp: basisPointsSchema.default(0),
    /** PRC-15 (D-191): most the funder pays over the whole campaign; null = no cap. */
    campaignCapPaisa: positivePaisaSchema.nullable().default(null),
    /** PRC-15: most the funder pays for one customer over the campaign; null = no cap. */
    perCustomerCapPaisa: positivePaisaSchema.nullable().default(null),
  })
  .refine((funding) => (funding.source === "shop") === (funding.funderId === null), {
    error: "Name the funder, or choose the shop as the source",
    path: ["funderId"],
  })
  .refine((funding) => funding.source !== "shop" || funding.shareBp === 0, {
    error: "A shop-funded promotion has no funder share",
    path: ["shareBp"],
  });
export type PromotionFunding = z.output<typeof promotionFundingSchema>;

/** Caps (PRC-07, PRC-15). The API turns used amounts into the remaining budget for the engine. */
export const promotionLimitsSchema = z.strictObject({
  maxDiscountPerBillPaisa: positivePaisaSchema.nullable().default(null),
  campaignBudgetPaisa: positivePaisaSchema.nullable().default(null),
  perCustomerBudgetPaisa: positivePaisaSchema.nullable().default(null),
  maxUses: z.int().min(1).max(100_000_000).nullable().default(null),
  maxUsesPerCustomer: z.int().min(1).max(10_000).nullable().default(null),
});
export type PromotionLimits = z.output<typeof promotionLimitsSchema>;

export const promotionEligibilitySchema = z.strictObject({
  /** Only for an identified customer (CUS-04, member-only offers). */
  memberOnly: z.boolean().default(false),
  /** Empty = every customer group. A non-empty list implies member-only. */
  customerGroupIds: z.array(idSchema).max(50).default([]),
  /** Membership tiers (MKT-01). Empty = every tier. A non-empty list implies member-only. */
  tierIds: z.array(idSchema).max(20).default([]),
});
export type PromotionEligibility = z.output<typeof promotionEligibilitySchema>;

// ---------------------------------------------------------------------------------------------
// Configuration per type (stored in `promotions.config`, with `type` inside)

export const percentPromotionConfigSchema = z.strictObject({
  type: z.literal("percent"),
  percentBp: basisPointsSchema.min(1, { error: "Give a percentage above zero" }),
});

/** Taka off each unit (each piece, or each kg / litre of a weighed item). */
export const amountPromotionConfigSchema = z.strictObject({
  type: z.literal("amount"),
  amountPaisa: positivePaisaSchema,
});

/** A special price per unit while the promotion runs. */
export const fixedPricePromotionConfigSchema = z.strictObject({
  type: z.literal("fixed_price"),
  pricePaisa: nonNegativePaisaSchema,
});

/**
 * Buy `buyQtyMilli` of the promotion's items, get `getQtyMilli` of the reward items at
 * `rewardPercentBp` off (100% = free). Reward units become their own sale line (docs/07 §4.7).
 */
export const buyXGetYPromotionConfigSchema = z.strictObject({
  type: z.literal("buy_x_get_y"),
  buyQtyMilli: positiveMilliQtySchema,
  getQtyMilli: positiveMilliQtySchema,
  /** Empty = the same items as the promotion's targets. */
  rewardTargets: targetListSchema.default([]),
  rewardPercentBp: basisPointsSchema.min(1).default(10_000),
  maxApplications: maxApplicationsSchema,
  /**
   * When set, a reward the customer qualifies for but has not brought is added as a line of this
   * variant (gift items, or "buy 2 get 1" when only 2 were scanned).
   */
  autoAddRewardVariantId: idSchema.nullable().default(null),
});

/** "3 for ৳100": every `qtyMilli` of the promotion's items costs `pricePaisa`. */
export const multiBuyPromotionConfigSchema = z.strictObject({
  type: z.literal("multi_buy"),
  qtyMilli: positiveMilliQtySchema,
  pricePaisa: positivePaisaSchema,
  maxApplications: maxApplicationsSchema,
});

export const mixAndMatchRewardSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("set_price"), pricePaisa: positivePaisaSchema }),
  z.strictObject({
    kind: z.literal("percent"),
    percentBp: basisPointsSchema.min(1, { error: "Give a percentage above zero" }),
  }),
  /** The cheapest `freeQtyMilli` of every set is free. */
  z.strictObject({ kind: z.literal("cheapest_free"), freeQtyMilli: positiveMilliQtySchema }),
]);
export type MixAndMatchReward = z.output<typeof mixAndMatchRewardSchema>;

/** PRC-13: any `qtyMilli` units from the promotion's item group earn the reward. */
export const mixAndMatchPromotionConfigSchema = z
  .strictObject({
    type: z.literal("mix_and_match"),
    qtyMilli: positiveMilliQtySchema,
    reward: mixAndMatchRewardSchema,
    maxApplications: maxApplicationsSchema,
  })
  .refine(
    (config) =>
      config.reward.kind !== "cheapest_free" || config.reward.freeQtyMilli < config.qtyMilli,
    { error: "Fewer units can be free than make up the set", path: ["reward", "freeQtyMilli"] },
  );

/** A fixed set of components sold together at `pricePaisa` (e.g. tea + sugar + biscuits). */
export const bundlePricePromotionConfigSchema = z.strictObject({
  type: z.literal("bundle_price"),
  components: z
    .array(z.strictObject({ target: promotionTargetSchema, qtyMilli: positiveMilliQtySchema }))
    .min(2, { error: "A bundle has at least two components" })
    .max(10),
  pricePaisa: positivePaisaSchema,
  maxApplications: maxApplicationsSchema,
});

export const billRewardSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("percent"),
    percentBp: basisPointsSchema.min(1, { error: "Give a percentage above zero" }),
    maxDiscountPaisa: positivePaisaSchema.nullable().default(null),
  }),
  z.strictObject({ kind: z.literal("amount"), amountPaisa: positivePaisaSchema }),
  /** A free gift once the bill reaches the threshold. */
  z.strictObject({
    kind: z.literal("free_item"),
    variantId: idSchema,
    qtyMilli: positiveMilliQtySchema,
  }),
]);
export type BillReward = z.output<typeof billRewardSchema>;

/**
 * Bill-total discount: the highest tier whose minimum the eligible bill reaches applies. A
 * stackable bill discount applies on top of the best non-stackable one.
 */
export const billDiscountPromotionConfigSchema = z
  .strictObject({
    type: z.literal("bill_discount"),
    tiers: z
      .array(z.strictObject({ minBillPaisa: nonNegativePaisaSchema, reward: billRewardSchema }))
      .min(1)
      .max(10),
    stackable: z.boolean().default(false),
  })
  .refine(
    (config) =>
      config.tiers.every(
        (tier, i, all) => i === 0 || tier.minBillPaisa > (all[i - 1]?.minBillPaisa ?? 0),
      ),
    { error: "List the tiers from the lowest minimum bill up, without repeats", path: ["tiers"] },
  );

export const promotionConfigSchema = z.discriminatedUnion("type", [
  percentPromotionConfigSchema,
  amountPromotionConfigSchema,
  fixedPricePromotionConfigSchema,
  buyXGetYPromotionConfigSchema,
  multiBuyPromotionConfigSchema,
  mixAndMatchPromotionConfigSchema,
  bundlePricePromotionConfigSchema,
  billDiscountPromotionConfigSchema,
]);
export type PromotionConfig = z.output<typeof promotionConfigSchema>;
export type PromotionConfigInput = z.input<typeof promotionConfigSchema>;

// ---------------------------------------------------------------------------------------------
// Promotion definition, create, update, list

const definitionShape = {
  name: textSchema(120),
  description: nullableTextSchema(500).default(null),
  config: promotionConfigSchema,
  startsAt: instantSchema,
  /** Null = runs until it is ended. */
  endsAt: instantSchema.nullable().default(null),
  schedule: promotionScheduleSchema.nullable().default(null),
  /** Breaks ties between promotions giving the same saving: the higher number wins. */
  priority: z.int().min(0).max(1000).default(0),
  /** Empty = every branch (PRC-03). */
  branchIds: z.array(idSchema).max(500).default([]),
  /** Empty = POS and online. */
  channels: z.array(z.enum(SALE_CHANNELS)).max(SALE_CHANNELS.length).default([]),
  /** Every item (subject to exclusions) instead of a target list. */
  appliesToAll: z.boolean().default(false),
  targets: targetListSchema.default([]),
  /** PRC-17: items, products, categories or brands the promotion never touches. */
  exclusions: targetListSchema.default([]),
  eligibility: promotionEligibilitySchema.default({
    memberOnly: false,
    customerGroupIds: [],
    tierIds: [],
  }),
  /** Applies only with one of its coupons (PRC-07). */
  couponOnly: z.boolean().default(false),
  tender: promotionTenderSchema.nullable().default(null),
  limits: promotionLimitsSchema.default({
    maxDiscountPerBillPaisa: null,
    campaignBudgetPaisa: null,
    perCustomerBudgetPaisa: null,
    maxUses: null,
    maxUsesPerCustomer: null,
  }),
  funding: promotionFundingSchema.default({
    source: "shop",
    funderId: null,
    shareBp: 0,
    campaignCapPaisa: null,
    perCustomerCapPaisa: null,
  }),
  isActive: z.boolean().default(true),
};

type DefinitionOutput = z.output<z.ZodObject<typeof definitionShape>>;

/** Cross-field rules of a whole promotion; the API also runs them on the merged result of a PATCH. */
export function promotionDefinitionIssues(
  promotion: DefinitionOutput,
): { path: (string | number)[]; message: string }[] {
  const issues: { path: (string | number)[]; message: string }[] = [];
  const { config } = promotion;
  if (promotion.endsAt !== null && Date.parse(promotion.endsAt) <= Date.parse(promotion.startsAt)) {
    issues.push({ path: ["endsAt"], message: "The promotion must end after it starts" });
  }
  if (promotion.appliesToAll && promotion.targets.length > 0) {
    issues.push({ path: ["targets"], message: "Choose all items or a target list, not both" });
  }
  if (config.type === "bundle_price") {
    if (promotion.appliesToAll || promotion.targets.length > 0) {
      issues.push({ path: ["targets"], message: "A bundle's items are its components" });
    }
  } else if (config.type !== "bill_discount") {
    if (!promotion.appliesToAll && promotion.targets.length === 0) {
      issues.push({ path: ["targets"], message: "Choose the items the promotion applies to" });
    }
  }
  const { limits, eligibility } = promotion;
  const perCustomer = limits.perCustomerBudgetPaisa !== null || limits.maxUsesPerCustomer !== null;
  const needsMember = eligibility.customerGroupIds.length > 0 || eligibility.tierIds.length > 0;
  if ((perCustomer || needsMember) && !eligibility.memberOnly) {
    issues.push({
      path: ["eligibility", "memberOnly"],
      message: "Per-customer limits and group or tier offers are for identified customers only",
    });
  }
  if (
    (promotion.funding.campaignCapPaisa !== null ||
      promotion.funding.perCustomerCapPaisa !== null) &&
    promotion.funding.source === "shop"
  ) {
    issues.push({
      path: ["funding", "campaignCapPaisa"],
      message: "Caps are for a funder's share",
    });
  }
  if (promotion.funding.perCustomerCapPaisa !== null && !promotion.eligibility.memberOnly) {
    issues.push({
      path: ["eligibility", "memberOnly"],
      message: "Per-customer limits and group or tier offers are for identified customers only",
    });
  }
  if (promotion.funding.source !== "shop" && promotion.funding.shareBp === 0) {
    issues.push({ path: ["funding", "shareBp"], message: "Give the funder's share" });
  }
  return issues;
}

function refineDefinition(promotion: DefinitionOutput, ctx: z.RefinementCtx) {
  for (const issue of promotionDefinitionIssues(promotion)) {
    ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
  }
}

/** A complete promotion (create, or the merged result of an update). */
export const promotionDefinitionSchema = z
  .strictObject(definitionShape)
  .superRefine(refineDefinition);
export type PromotionDefinition = z.output<typeof promotionDefinitionSchema>;

export const createPromotionBodySchema = z
  .strictObject({ id: idSchema, ...definitionShape })
  .superRefine(refineDefinition);
export type CreatePromotionBody = z.input<typeof createPromotionBodySchema>;

/** PATCH: the API merges the stored promotion with these fields and checks the result. */
export const updatePromotionBodySchema = z
  .strictObject({
    name: definitionShape.name.optional(),
    description: nullableTextSchema(500).optional(),
    config: promotionConfigSchema.optional(),
    startsAt: instantSchema.optional(),
    endsAt: instantSchema.nullable().optional(),
    schedule: promotionScheduleSchema.nullable().optional(),
    priority: z.int().min(0).max(1000).optional(),
    branchIds: z.array(idSchema).max(500).optional(),
    channels: z.array(z.enum(SALE_CHANNELS)).max(SALE_CHANNELS.length).optional(),
    appliesToAll: z.boolean().optional(),
    targets: targetListSchema.optional(),
    exclusions: targetListSchema.optional(),
    eligibility: promotionEligibilitySchema.optional(),
    couponOnly: z.boolean().optional(),
    tender: promotionTenderSchema.nullable().optional(),
    limits: promotionLimitsSchema.optional(),
    funding: promotionFundingSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdatePromotionBody = z.input<typeof updatePromotionBodySchema>;

/** End a running promotion now (or at a later instant) and say why. */
export const endPromotionBodySchema = z.strictObject({
  endsAt: instantSchema.optional(),
  reason: textSchema(300),
});

export const PROMOTION_STATUSES = ["scheduled", "running", "ended", "inactive"] as const;
export type PromotionStatus = (typeof PROMOTION_STATUSES)[number];

/** Running, scheduled, ended or switched off, at the instant `now`. */
export function promotionStatus(
  promotion: {
    readonly isActive: boolean;
    readonly startsAt: string;
    readonly endsAt: string | null;
  },
  now: string,
): PromotionStatus {
  if (!promotion.isActive) return "inactive";
  const at = Date.parse(now);
  if (Date.parse(promotion.startsAt) > at) return "scheduled";
  if (promotion.endsAt !== null && Date.parse(promotion.endsAt) <= at) return "ended";
  return "running";
}

export const promotionListQuerySchema = listQuerySchema({
  sort: ["name", "startsAt", "endsAt", "priority", "createdAt"],
  defaultSort: "-startsAt",
  filters: {
    status: z.enum([...PROMOTION_STATUSES, "all"]).default("all"),
    type: z.enum(PROMOTION_TYPES).optional(),
    branchId: idSchema.optional(),
    /** Promotions touching this variant (directly or through its product, category or brand). */
    variantId: idSchema.optional(),
    couponOnly: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  },
});
export type PromotionListQuery = z.input<typeof promotionListQuerySchema>;

export interface PromotionTargetDto {
  readonly type: PromotionTargetType;
  readonly id: string;
  /** Name of the variant, product, category or brand. */
  readonly name: string;
}

export interface PromotionDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly type: PromotionType;
  readonly config: PromotionConfig;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly schedule: PromotionSchedule | null;
  readonly priority: number;
  readonly status: PromotionStatus;
  readonly branches: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
  }[];
  readonly channels: readonly (typeof SALE_CHANNELS)[number][];
  readonly appliesToAll: boolean;
  readonly targets: readonly PromotionTargetDto[];
  readonly exclusions: readonly PromotionTargetDto[];
  readonly eligibility: PromotionEligibility;
  readonly couponOnly: boolean;
  readonly couponCount: number;
  readonly tender: PromotionTender | null;
  readonly limits: PromotionLimits;
  readonly funding: PromotionFunding;
  readonly usage: {
    readonly uses: number;
    readonly discountPaisa: number;
  };
  readonly isActive: boolean;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Coupons (PRC-07)

/** Coupon codes are matched without regard to case and surrounding spaces. */
export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase();
}

export const couponCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{2,29}$/, { error: "Use 3–30 letters, digits or dashes" });

const couponShape = {
  maxUses: z.int().min(1).max(100_000_000).nullable().default(null),
  maxUsesPerCustomer: z.int().min(1).max(10_000).nullable().default(null),
  minBillPaisa: nonNegativePaisaSchema.default(paisa(0)),
  validFrom: instantSchema.nullable().default(null),
  validTo: instantSchema.nullable().default(null),
  /** A coupon issued to one customer (MKT-08). */
  customerId: idSchema.nullable().default(null),
};

export const createCouponBodySchema = z
  .strictObject({ id: idSchema, code: couponCodeSchema, promotionId: idSchema, ...couponShape })
  .refine(
    (coupon) =>
      coupon.validFrom === null ||
      coupon.validTo === null ||
      Date.parse(coupon.validTo) > Date.parse(coupon.validFrom),
    { error: "The coupon must stop being valid after it starts", path: ["validTo"] },
  );
export type CreateCouponBody = z.input<typeof createCouponBodySchema>;

export const updateCouponBodySchema = z
  .strictObject({
    maxUses: z.int().min(1).max(100_000_000).nullable().optional(),
    maxUsesPerCustomer: z.int().min(1).max(10_000).nullable().optional(),
    minBillPaisa: nonNegativePaisaSchema.optional(),
    validFrom: instantSchema.nullable().optional(),
    validTo: instantSchema.nullable().optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateCouponBody = z.input<typeof updateCouponBodySchema>;

export const couponListQuerySchema = listQuerySchema({
  sort: ["code", "createdAt"],
  defaultSort: "-createdAt",
  filters: {
    promotionId: idSchema.optional(),
    customerId: idSchema.optional(),
    status: z.enum(["active", "inactive", "all"]).default("active"),
  },
});

export interface CouponDto {
  readonly id: string;
  readonly code: string;
  readonly promotion: { readonly id: string; readonly name: string };
  readonly maxUses: number | null;
  readonly maxUsesPerCustomer: number | null;
  readonly usedCount: number;
  readonly minBillPaisa: number;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Quantity price tiers (PRC-08)

export const MAX_PRICE_TIERS = 10;

export const priceTierSchema = z.strictObject({
  /** The tier price applies when the cart holds at least this much of the SKU. */
  minQtyMilli: positiveMilliQtySchema,
  pricePaisa: positivePaisaSchema,
});
export type PriceTier = z.output<typeof priceTierSchema>;

/** Replaces all tiers of a variant. Larger quantities never cost more per unit. */
export const setPriceTiersBodySchema = z.strictObject({
  tiers: z
    .array(priceTierSchema)
    .max(MAX_PRICE_TIERS)
    .superRefine((tiers, ctx) => {
      tiers.forEach((tier, index) => {
        const previous = tiers[index - 1];
        if (previous === undefined) return;
        if (tier.minQtyMilli <= previous.minQtyMilli) {
          ctx.addIssue({
            code: "custom",
            path: [index, "minQtyMilli"],
            message: "List the tiers from the smallest quantity up, without repeats",
          });
        }
        if (tier.pricePaisa > previous.pricePaisa) {
          ctx.addIssue({
            code: "custom",
            path: [index, "pricePaisa"],
            message: "A larger quantity cannot cost more per unit",
          });
        }
      });
    }),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});
export type SetPriceTiersBody = z.input<typeof setPriceTiersBodySchema>;

export interface PriceTierDto {
  readonly minQtyMilli: number;
  readonly pricePaisa: number;
}

// ---------------------------------------------------------------------------------------------
// Government-fixed maximum prices (PRC-10)

export const createGovernmentPriceBodySchema = z.strictObject({
  id: idSchema,
  variantId: idSchema,
  maxPricePaisa: positivePaisaSchema,
  effectiveFrom: businessDateSchema,
  /** Gazette or order reference. */
  reference: textSchema(200),
});
export type CreateGovernmentPriceBody = z.input<typeof createGovernmentPriceBodySchema>;

export interface GovernmentPriceDto {
  readonly id: string;
  readonly variantId: string;
  readonly maxPricePaisa: number;
  readonly effectiveFrom: string;
  readonly reference: string;
  /** Always set by the API. */
  readonly isActive?: boolean;
  readonly variant?: { readonly id: string; readonly sku: string; readonly name: string };
  readonly createdAt: string;
}

export const governmentPriceListQuerySchema = listQuerySchema({
  sort: ["effectiveFrom", "maxPricePaisa"],
  defaultSort: "-effectiveFrom",
  filters: {
    variantId: idSchema.optional(),
    status: z.enum(["active", "inactive", "all"]).default("active"),
  },
});

// ---------------------------------------------------------------------------------------------
// Per-customer purchase limits during shortages (PRC-20)

export const PURCHASE_LIMIT_PERIODS = ["bill", "day", "week", "month"] as const;
export type PurchaseLimitPeriod = (typeof PURCHASE_LIMIT_PERIODS)[number];

export const purchaseLimitBodySchema = z.strictObject({
  /** Null removes the limit. */
  limitMilli: positiveMilliQtySchema.nullable(),
  period: z.enum(PURCHASE_LIMIT_PERIODS).default("day"),
  reason: nullableTextSchema(300).default(null),
});
export type PurchaseLimitBody = z.input<typeof purchaseLimitBodySchema>;

/** Where a limit applies: omit `branchId` for every branch. */
export const purchaseLimitScopeQuerySchema = z.strictObject({ branchId: idSchema.optional() });

export const purchaseLimitListQuerySchema = listQuerySchema({
  sort: ["updatedAt"],
  defaultSort: "-updatedAt",
  filters: {
    variantId: idSchema.optional(),
    branchId: idSchema.optional(),
    status: z.enum(["active", "inactive", "all"]).default("active"),
  },
});

export interface PurchaseLimitDto {
  readonly id: string;
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  /** Null: every branch. */
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly limitMilli: number;
  readonly period: PurchaseLimitPeriod;
  readonly reason: string | null;
  readonly isActive: boolean;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Printable price list per branch (PRC-11)

export const priceListQuerySchema = z.strictObject({
  /** The acting branch when omitted. */
  branchId: idSchema.optional(),
  categoryId: idSchema.optional(),
});

export interface PriceListRowDto {
  readonly variantId: string;
  readonly sku: string;
  readonly name: string;
  readonly unitCode: string;
  /** The shelf price the counter charges: branch, else zone, else base price. */
  readonly pricePaisa: number;
  readonly priceSource: PriceSource;
  readonly mrpPaisa: number | null;
  readonly governmentMaxPricePaisa: number | null;
  /** When this price last changed (null: never since it was created). */
  readonly priceChangedAt: string | null;
}

export interface PriceListDto {
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly generatedAt: string;
  /** The latest price change among the rows: the "last updated" time to display. */
  readonly lastUpdatedAt: string | null;
  readonly rows: readonly PriceListRowDto[];
}

const BASIS_POINTS = 10_000n;

/**
 * PRC-15 (D-191): the discount a funder cap still allows. A funder paying `shareBp` of each
 * discount reaches `remainingFundedPaisa` after this much discount (rounded down, so the cap holds).
 */
export function discountAllowedByFunderCap(remainingFundedPaisa: number, shareBp: number): number {
  if (shareBp <= 0) return Number.MAX_SAFE_INTEGER;
  if (remainingFundedPaisa <= 0) return 0;
  return Number((BigInt(remainingFundedPaisa) * BASIS_POINTS) / BigInt(shareBp));
}
