/**
 * Requests and responses of the catalog (CAT-01…05, 07, 08, 13, 14, 16): categories, brands,
 * units, products with variants (SKUs), barcodes, pack units and per-branch settings.
 * Selling prices change only through `schemas/pricing.ts` (PRC-01, 02).
 */
import { z } from "zod";
import { drugInfoSchema, type DrugInfoDto } from "./pharmacy";
import { gtinKind, looksLikeGtin } from "../barcode";
import { MILLI, milliQty } from "../money";
import type { FileRefDto } from "./org";
import {
  activeFilterSchema,
  basisPointsSchema,
  booleanQuerySchema,
  businessDateSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  listQuerySchema,
  nonNegativeMilliQtySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  positiveMilliQtySchema,
  positivePaisaSchema,
  textSchema,
} from "./common";

export const SALE_TYPES = ["piece", "weight", "volume"] as const;
export type SaleType = (typeof SALE_TYPES)[number];
export const SALE_TYPE_LABELS: Readonly<Record<SaleType, string>> = {
  piece: "By the piece",
  weight: "By weight",
  volume: "By volume",
};

/** CAT-13: discontinued = no more purchasing; blocked = no selling. */
export const PRODUCT_STATUSES = ["active", "discontinued", "blocked"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export const PRODUCT_STATUS_LABELS: Readonly<Record<ProductStatus, string>> = {
  active: "Active",
  discontinued: "Discontinued (no purchasing)",
  blocked: "Blocked (no selling)",
};

export const BARCODE_KINDS = ["ean13", "ean8", "upca", "inhouse", "other"] as const;
export type BarcodeKind = (typeof BARCODE_KINDS)[number];

export const STORAGE_CONDITIONS = ["ambient", "cool_dry", "chilled", "frozen"] as const;
export type StorageCondition = (typeof STORAGE_CONDITIONS)[number];
export const STORAGE_CONDITION_LABELS: Readonly<Record<StorageCondition, string>> = {
  ambient: "Room temperature",
  cool_dry: "Cool and dry place",
  chilled: "Chilled (2–8 °C)",
  frozen: "Frozen (−18 °C or colder)",
};

/** CAT-23 (D-190): packaging a courier will not carry safely. Stored values. */
export const COURIER_HAZARDS = ["liquid", "glass"] as const;
export type CourierHazard = (typeof COURIER_HAZARDS)[number];
export const COURIER_HAZARD_LABELS: Readonly<Record<CourierHazard, string>> = {
  liquid: "Liquid",
  glass: "Glass",
};

/** Why an item may not go by courier: its packaging, its cold chain, or the manual flag. */
export const COURIER_BLOCK_REASONS = ["liquid", "glass", "chilled", "frozen", "flagged"] as const;
export type CourierBlockReason = (typeof COURIER_BLOCK_REASONS)[number];
export const COURIER_BLOCK_REASON_LABELS: Readonly<Record<CourierBlockReason, string>> = {
  liquid: "Liquid",
  glass: "Glass",
  chilled: "Chilled",
  frozen: "Frozen",
  flagged: "Marked not courier-safe",
};

/** Reasons a shop may allow (a cold-chain courier, sturdy packing); `flagged` never is. */
export const COURIER_ALLOWABLE_REASONS = ["liquid", "glass", "chilled", "frozen"] as const;
export type CourierAllowableReason = (typeof COURIER_ALLOWABLE_REASONS)[number];

/**
 * CAT-23: why a product may not be shipped by courier, after what the shop allows
 * (`online.courierAllowedHazards`). Empty = courier-safe.
 */
export function courierBlockReasons(
  product: {
    readonly courierSafe: boolean;
    readonly courierHazards: readonly CourierHazard[];
    readonly storageCondition: StorageCondition | null;
  },
  allowed: readonly CourierAllowableReason[] = [],
): CourierBlockReason[] {
  const cold: CourierBlockReason[] =
    product.storageCondition === "chilled" || product.storageCondition === "frozen"
      ? [product.storageCondition]
      : [];
  const found: CourierBlockReason[] = [
    ...product.courierHazards,
    ...cold,
    ...(product.courierSafe ? [] : (["flagged"] as const)),
  ];
  const allowedSet = new Set<CourierBlockReason>(allowed);
  return COURIER_BLOCK_REASONS.filter(
    (reason) => found.includes(reason) && !allowedSet.has(reason),
  );
}

const courierHazardsSchema = z
  .array(z.enum(COURIER_HAZARDS))
  .max(COURIER_HAZARDS.length)
  .refine((list) => new Set(list).size === list.length, "Each hazard once");

/**
 * Legally restricted product classes (CAT-20). They drive rules elsewhere: banned packaging cannot
 * be ordered or received (CAT-22); tobacco and infant formula rules follow at the POS (CAT-21),
 * in promotions and in the online store.
 */
export const RESTRICTED_CLASSES = ["tobacco", "infant_formula", "banned_packaging"] as const;
export type RestrictedClass = (typeof RESTRICTED_CLASSES)[number];

/** Places near which a branch may not sell tobacco (CAT-21). */
export const SENSITIVE_SITES = ["school", "hospital", "playground"] as const;
export type SensitiveSite = (typeof SENSITIVE_SITES)[number];

/** D-159 (Q-CAT21): the smallest tobacco pack sold by the piece, by default (`sales.tobaccoMinPackCount`). */
export const TOBACCO_MIN_PACK_DEFAULT = 10;

/**
 * CAT-21: why a SKU may not be sold at a branch under the tobacco rules, or null. Tobacco sold by
 * the piece must come in packs of at least `minPackCount` sticks (no single sticks; 10 by default,
 * D-159), and no tobacco is sold at a branch near a school, hospital or playground.
 */
export function tobaccoSaleBlock(
  item: {
    readonly restrictedClass: RestrictedClass | null;
    readonly saleType: "piece" | "weight" | "volume";
    readonly contentCount: number | null;
  },
  branchNear: SensitiveSite | null,
  minPackCount: number = TOBACCO_MIN_PACK_DEFAULT,
): string | null {
  if (item.restrictedClass !== "tobacco") return null;
  if (branchNear !== null) return `Tobacco may not be sold at this branch (near a ${branchNear})`;
  const least = Math.max(minPackCount, 2);
  if (item.saleType === "piece" && (item.contentCount === null || item.contentCount < least)) {
    return `Single sticks may not be sold: tobacco comes in packs of at least ${least}; set the pack size (pieces per pack) of this SKU`;
  }
  return null;
}

/** CAT-21: tobacco is listed online without pictures. */
export function showsImagesOnline(restrictedClass: RestrictedClass | null): boolean {
  return restrictedClass !== "tobacco";
}
export const RESTRICTED_CLASS_LABELS: Readonly<Record<RestrictedClass, string>> = {
  tobacco: "Tobacco",
  infant_formula: "Infant formula (breast-milk substitute)",
  banned_packaging: "Banned packaging (e.g. polythene bags)",
};

/** Search synonyms and transliterations per product (CAT-26), e.g. "alu" for potato. */
export const MAX_SEARCH_ALIASES = 20;

export const MAX_CATEGORY_DEPTH = 3;
export const MAX_PRODUCT_IMAGES = 10;
export const MAX_VARIANTS_PER_PRODUCT = 100;
export const MAX_BARCODES_PER_VARIANT = 20;

// ---------------------------------------------------------------------------------------------
// Field schemas

/** URL slug: lower-case letters and digits in words joined by hyphens. */
export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    error: "Use lower-case letters and digits separated by hyphens",
  });

/** Lower-case hyphenated slug of any text (pure; used for defaults). */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/g, "");
}

export const skuSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9._-]{1,39}$/, {
    error: "Use 2–40 letters, digits, dots, dashes or underscores",
  });

/** A barcode as printed; numeric GTIN-length codes must have a valid check digit. */
export const barcodeCodeSchema = z
  .string()
  .trim()
  .regex(/^[0-9A-Za-z.-]{4,40}$/, { error: "Use 4–40 letters, digits, dots or dashes" })
  .refine((code) => !looksLikeGtin(code) || gtinKind(code) !== null, {
    error: "The check digit of this EAN/UPC barcode is wrong",
  });

/** HS code digits (dots and spaces removed), 4 to 10 digits. */
export const hsCodeSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[.\s]/g, ""))
  .pipe(z.string().regex(/^\d{4,10}$/, { error: "Use 4 to 10 digits" }));

/** ISO 3166-1 alpha-2 country code. */
export const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, { error: "Use the two-letter country code, e.g. BD" });

export const variantAttributesSchema = z
  .record(z.string().trim().min(1).max(30), z.string().trim().min(1).max(60))
  .refine((record) => Object.keys(record).length <= 10, { error: "At most 10 attributes" });

const unique = <T>(values: readonly T[]) => new Set(values).size === values.length;

// ---------------------------------------------------------------------------------------------
// Categories (3 levels), brands, units (CAT-01)

export const createCategoryBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(80),
  /** Derived from the name when omitted. */
  slug: slugSchema.optional(),
  parentId: idSchema.nullable().default(null),
  sortOrder: z.int().min(0).max(100_000).default(0),
  imageFileId: idSchema.nullable().default(null),
  /** CUS-03: purchases in this category (and below it) earn no loyalty points. */
  pointsExcluded: z.boolean().default(false),
  /** PRC-17: no promotion discounts items of this category (or its sub-categories). */
  promotionExcluded: z.boolean().default(false),
});
export type CreateCategoryBody = z.input<typeof createCategoryBodySchema>;

export const updateCategoryBodySchema = z
  .strictObject({
    name: textSchema(80).optional(),
    slug: slugSchema.optional(),
    parentId: idSchema.nullable().optional(),
    sortOrder: z.int().min(0).max(100_000).optional(),
    imageFileId: idSchema.nullable().optional(),
    pointsExcluded: z.boolean().optional(),
    promotionExcluded: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateCategoryBody = z.input<typeof updateCategoryBodySchema>;

export const categoryListQuerySchema = listQuerySchema({
  sort: ["name", "sortOrder", "createdAt"],
  defaultSort: "sortOrder",
  filters: {
    status: activeFilterSchema,
    parentId: z.union([idSchema, z.literal("root")]).optional(),
  },
});

export interface CategoryRefDto {
  readonly id: string;
  readonly name: string;
  readonly path: readonly string[];
}

export interface CategoryDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly parent: { readonly id: string; readonly name: string } | null;
  readonly path: readonly string[];
  readonly depth: number;
  readonly sortOrder: number;
  readonly image: FileRefDto | null;
  /** Earns no loyalty points (this category's own flag; one above it also excludes it). */
  readonly pointsExcluded: boolean;
  /** PRC-17. Always set by the API. */
  readonly promotionExcluded?: boolean;
  readonly isActive: boolean;
  readonly productCount: number;
  readonly childCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const createBrandBodySchema = z.strictObject({ id: idSchema, name: textSchema(80) });
export const updateBrandBodySchema = z.strictObject({
  name: textSchema(80),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});
export const brandListQuerySchema = listQuerySchema({
  sort: ["name", "createdAt"],
  defaultSort: "name",
  filters: { status: activeFilterSchema },
});

export interface BrandDto {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly productCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const unitCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z]{1,8}$/, { error: "Use 1 to 8 letters" });

export const createUnitBodySchema = z.strictObject({
  id: idSchema,
  code: unitCodeSchema,
  name: textSchema(40),
  /** Weighed or measured units (kg, l) take fractions; counted units (pc, ctn) do not. */
  allowsFraction: z.boolean(),
});
export const updateUnitBodySchema = z.strictObject({
  name: textSchema(40),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});
export const unitListQuerySchema = listQuerySchema({
  sort: ["code", "name"],
  defaultSort: "code",
  filters: { status: activeFilterSchema },
});

export interface UnitDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly allowsFraction: boolean;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Barcodes and packs (CAT-03, CAT-05)

/** A barcode for a new or existing variant: a printed code, or `generate` for in-house EAN-13. */
export const barcodeInputSchema = z
  .strictObject({
    code: barcodeCodeSchema.optional(),
    generate: z.literal(true).optional(),
    /** Units one scan sells: 1000 for a single unit, 12000 for a carton of 12. */
    packQtyMilli: positiveMilliQtySchema.default(milliQty(MILLI)),
    isPrimary: z.boolean().default(false),
  })
  .refine((barcode) => (barcode.code === undefined) !== (barcode.generate === undefined), {
    error: "Give the printed code or ask to generate one",
    path: ["code"],
  });
export type BarcodeInput = z.output<typeof barcodeInputSchema>;

export const addBarcodeBodySchema = z
  .strictObject({
    id: idSchema,
    code: barcodeCodeSchema.optional(),
    generate: z.literal(true).optional(),
    packQtyMilli: positiveMilliQtySchema.default(milliQty(MILLI)),
    /** Ties the barcode to a pack unit; its quantity must equal the pack's factor. */
    packId: idSchema.nullable().default(null),
    isPrimary: z.boolean().default(false),
  })
  .refine((barcode) => (barcode.code === undefined) !== (barcode.generate === undefined), {
    error: "Give the printed code or ask to generate one",
    path: ["code"],
  });

/** A pack unit: `factorMilli` base milli-units per pack (a carton of 12 pieces = 12000). */
export const packInputSchema = z.strictObject({
  id: idSchema,
  unitId: idSchema,
  factorMilli: z.int().min(2).max(100_000_000),
  isPurchaseDefault: z.boolean().default(false),
  /** Optional pack-level barcode; it sells `factorMilli` units. */
  barcode: barcodeCodeSchema.nullable().default(null),
});
export type PackInput = z.output<typeof packInputSchema>;

export const updatePackBodySchema = z.strictObject({
  isPurchaseDefault: z.boolean(),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});

// ---------------------------------------------------------------------------------------------
// Products and variants (CAT-02, 04, 08, 13, 16)

export const variantInputSchema = z.strictObject({
  id: idSchema,
  /** Generated (`P000123`) when omitted. */
  sku: skuSchema.optional(),
  name: textSchema(120),
  attributes: variantAttributesSchema.default({}),
  /** Printed maximum retail price, VAT included; null for goods sold without one (loose produce). */
  mrpPaisa: positivePaisaSchema.nullable().default(null),
  /** Base selling price, VAT included (docs/07 §3.1); never above the MRP. */
  pricePaisa: nonNegativePaisaSchema,
  isDefault: z.boolean().default(false),
  barcodes: z.array(barcodeInputSchema).max(MAX_BARCODES_PER_VARIANT).default([]),
  packs: z.array(packInputSchema).max(10).default([]),
});
export type VariantInput = z.output<typeof variantInputSchema>;

/** Synonyms that also find a product in search; each once, in any letter case. */
export const searchAliasesSchema = z
  .array(textSchema(60))
  .max(MAX_SEARCH_ALIASES, { error: `At most ${MAX_SEARCH_ALIASES} search words` })
  .refine((aliases) => unique(aliases.map((alias) => alias.toLowerCase())), {
    error: "A search word is listed twice",
  });

const complianceShape = {
  bstiLicenceNo: nullableTextSchema(60),
  /** BFSA registration of the food product (CAT-19), printed on food packs and repack labels. */
  bfsaNo: nullableTextSchema(60),
  bfsaValidUntil: businessDateSchema.nullable(),
  restrictedClass: z.enum(RESTRICTED_CLASSES).nullable(),
  countryOfOrigin: countryCodeSchema.nullable(),
  importer: nullableTextSchema(200),
  ingredients: nullableTextSchema(2000),
  allergens: nullableTextSchema(500),
  storageCondition: z.enum(STORAGE_CONDITIONS).nullable(),
  storageInstructions: nullableTextSchema(200),
};

/** Problems a variant list has on its own (duplicates, MRP, whole pieces). */
export function variantListIssues(
  variants: readonly VariantInput[],
  saleType: SaleType,
): { path: (string | number)[]; message: string }[] {
  const issues: { path: (string | number)[]; message: string }[] = [];
  const skus = variants.map((variant) => variant.sku).filter((sku) => sku !== undefined);
  if (!unique(skus)) issues.push({ path: ["variants"], message: "Two variants share a SKU" });
  const codes = variants.flatMap((variant) => [
    ...variant.barcodes.map((barcode) => barcode.code).filter((code) => code !== undefined),
    ...variant.packs.map((pack) => pack.barcode).filter((code) => code !== null),
  ]);
  if (!unique(codes)) issues.push({ path: ["variants"], message: "A barcode is listed twice" });
  if (variants.filter((variant) => variant.isDefault).length > 1) {
    issues.push({ path: ["variants"], message: "Only one variant can be the default" });
  }
  variants.forEach((variant, index) => {
    if (variant.mrpPaisa !== null && variant.pricePaisa > variant.mrpPaisa) {
      issues.push({
        path: ["variants", index, "pricePaisa"],
        message: "The price cannot be above the MRP",
      });
    }
    if (variant.barcodes.filter((barcode) => barcode.isPrimary).length > 1) {
      issues.push({ path: ["variants", index, "barcodes"], message: "Only one primary barcode" });
    }
    if (saleType === "piece") {
      variant.barcodes.forEach((barcode, barcodeIndex) => {
        if (barcode.packQtyMilli % MILLI !== 0) {
          issues.push({
            path: ["variants", index, "barcodes", barcodeIndex, "packQtyMilli"],
            message: "Pieces are sold whole",
          });
        }
      });
      variant.packs.forEach((pack, packIndex) => {
        if (pack.factorMilli % MILLI !== 0) {
          issues.push({
            path: ["variants", index, "packs", packIndex, "factorMilli"],
            message: "A pack holds whole pieces",
          });
        }
      });
    }
  });
  return issues;
}

/** CAT-15: up to ten years. */
export const warrantyMonthsSchema = z.int().min(1).max(120);

export const createProductBodySchema = z
  .strictObject({
    id: idSchema,
    name: textSchema(160),
    slug: slugSchema.optional(),
    categoryId: idSchema,
    brandId: idSchema.nullable().default(null),
    description: nullableTextSchema(4000).default(null),
    baseUnitId: idSchema,
    saleType: z.enum(SALE_TYPES),
    vatRateBp: basisPointsSchema,
    /** VAT-17: exempt supply (no output VAT, unlike a 0 % rate); counts for input-credit apportionment. */
    vatExempt: z.boolean().default(false),
    hsCode: hsCodeSchema.nullable().default(null),
    trackExpiry: z.boolean().default(false),
    shelfLifeDays: z.int().min(1).max(3650).nullable().default(null),
    isOnline: z.boolean().default(false),
    bstiLicenceNo: complianceShape.bstiLicenceNo.default(null),
    countryOfOrigin: complianceShape.countryOfOrigin.default(null),
    importer: complianceShape.importer.default(null),
    ingredients: complianceShape.ingredients.default(null),
    allergens: complianceShape.allergens.default(null),
    storageCondition: complianceShape.storageCondition.default(null),
    storageInstructions: complianceShape.storageInstructions.default(null),
    bfsaNo: complianceShape.bfsaNo.default(null),
    bfsaValidUntil: complianceShape.bfsaValidUntil.default(null),
    restrictedClass: complianceShape.restrictedClass.default(null),
    /** 7.X1: medicine details; a drug must be expiry-tracked. */
    drug: drugInfoSchema.nullable().default(null),
    /** 7.X2: optional Bangla name, printed on repack and shelf labels (raster). */
    nameBn: nullableTextSchema(160).default(null),
    /** PRC-17: no promotion discounts this product. */
    promotionExcluded: z.boolean().default(false),
    /** CAT-23: false = never shipped by courier, whatever its packaging. */
    courierSafe: z.boolean().default(true),
    /** CAT-23: liquid or glass packaging. */
    courierHazards: courierHazardsSchema.default([]),
    /** CAT-15 / WMS-11: each unit has a serial or IMEI, captured at receipt and sale. */
    trackSerial: z.boolean().default(false),
    /** CAT-15: the warranty a sale gives, in months; null = none. */
    warrantyMonths: warrantyMonthsSchema.nullable().default(null),
    searchAliases: searchAliasesSchema.default([]),
    variants: z.array(variantInputSchema).min(1).max(MAX_VARIANTS_PER_PRODUCT),
  })
  .superRefine((body, ctx) => {
    if (body.drug !== null && !body.trackExpiry) {
      ctx.addIssue({
        code: "custom",
        message: "Medicines are tracked by batch and expiry",
        path: ["trackExpiry"],
      });
    }
    if (body.trackSerial && body.saleType !== "piece") {
      ctx.addIssue({
        code: "custom",
        message: "Only products sold by the piece can carry serial numbers",
        path: ["trackSerial"],
      });
    }
    for (const issue of variantListIssues(body.variants, body.saleType)) {
      ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
    }
  });
export type CreateProductBody = z.input<typeof createProductBodySchema>;

/** Base unit and sale type are fixed at creation: stock quantities are counted in them. */
export const updateProductBodySchema = z
  .strictObject({
    name: textSchema(160).optional(),
    slug: slugSchema.optional(),
    categoryId: idSchema.optional(),
    brandId: idSchema.nullable().optional(),
    description: nullableTextSchema(4000).optional(),
    vatRateBp: basisPointsSchema.optional(),
    vatExempt: z.boolean().optional(),
    hsCode: hsCodeSchema.nullable().optional(),
    trackExpiry: z.boolean().optional(),
    shelfLifeDays: z.int().min(1).max(3650).nullable().optional(),
    isOnline: z.boolean().optional(),
    bstiLicenceNo: complianceShape.bstiLicenceNo.optional(),
    countryOfOrigin: complianceShape.countryOfOrigin.optional(),
    importer: complianceShape.importer.optional(),
    ingredients: complianceShape.ingredients.optional(),
    allergens: complianceShape.allergens.optional(),
    storageCondition: complianceShape.storageCondition.optional(),
    storageInstructions: complianceShape.storageInstructions.optional(),
    bfsaNo: complianceShape.bfsaNo.optional(),
    bfsaValidUntil: complianceShape.bfsaValidUntil.optional(),
    restrictedClass: complianceShape.restrictedClass.optional(),
    drug: drugInfoSchema.nullable().optional(),
    nameBn: nullableTextSchema(160).optional(),
    promotionExcluded: z.boolean().optional(),
    courierSafe: z.boolean().optional(),
    courierHazards: courierHazardsSchema.optional(),
    trackSerial: z.boolean().optional(),
    warrantyMonths: warrantyMonthsSchema.nullable().optional(),
    searchAliases: searchAliasesSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateProductBody = z.input<typeof updateProductBodySchema>;

export const statusChangeBodySchema = z.strictObject({
  status: z.enum(PRODUCT_STATUSES),
  reason: textSchema(500),
});

export const createVariantBodySchema = variantInputSchema;

export const updateVariantBodySchema = z
  .strictObject({
    name: textSchema(120).optional(),
    attributes: variantAttributesSchema.optional(),
    /** Lowering the MRP below a selling price in force or scheduled is refused. */
    mrpPaisa: positivePaisaSchema.nullable().optional(),
    isDefault: z.literal(true).optional(),
    sortOrder: z.int().min(0).max(10_000).optional(),
    /**
     * Units inside one sold unit, e.g. 20 cigarettes in a pack (CAT-21: tobacco sold by the
     * piece needs at least 2, so single sticks cannot be sold).
     */
    contentCount: z.int().min(1).max(10_000).nullable().optional(),
    /** CAT-06: the five-digit code the shop's scales print on labels; unique across SKUs. */
    scaleCode: z
      .string()
      .regex(/^\d{5}$/, { error: "Use the five digits the scale prints" })
      .nullable()
      .optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

/** Per-branch listing and stock levels of a variant (CAT-08). Prices go through pricing. */
export const variantBranchBodySchema = z
  .strictObject({
    isListed: z.boolean(),
    minQtyMilli: nonNegativeMilliQtySchema.nullable(),
    maxQtyMilli: nonNegativeMilliQtySchema.nullable(),
    reorderQtyMilli: nonNegativeMilliQtySchema.nullable(),
    /** INV-11: the legal maximum holding (anti-hoarding); left out keeps the stored value. */
    legalMaxQtyMilli: nonNegativeMilliQtySchema.nullable().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) =>
      body.minQtyMilli === null ||
      body.maxQtyMilli === null ||
      body.maxQtyMilli >= body.minQtyMilli,
    { error: "The maximum cannot be below the minimum", path: ["maxQtyMilli"] },
  );

export const variantBranchParamsSchema = z.strictObject({ id: idSchema, branchId: idSchema });

export const productListQuerySchema = listQuerySchema({
  sort: ["name", "createdAt", "updatedAt"],
  defaultSort: "name",
  filters: {
    status: z.enum([...PRODUCT_STATUSES, "all"]).default("all"),
    /** Products of this category and of every category below it. */
    categoryId: idSchema.optional(),
    brandId: idSchema.optional(),
    saleType: z.enum(SALE_TYPES).optional(),
    isOnline: booleanQuerySchema.optional(),
    trackExpiry: booleanQuerySchema.optional(),
  },
});
export type ProductListQuery = z.input<typeof productListQuerySchema>;

/** CAT-14: one box finds a SKU by barcode, SKU or (typo-tolerant) name. */
export const catalogSearchQuerySchema = z.strictObject({
  q: z.string().trim().min(1, { error: "Type something to search for" }).max(100),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  /** Include blocked, discontinued and inactive items (back office); the POS leaves it off. */
  includeInactive: booleanQuerySchema.default(false),
});

export const barcodeParamSchema = z.strictObject({ code: z.string().trim().min(1).max(40) });

export const variantBarcodeParamsSchema = z.strictObject({ id: idSchema, barcodeId: idSchema });
export const variantPackParamsSchema = z.strictObject({ id: idSchema, packId: idSchema });

// ---------------------------------------------------------------------------------------------
// Product images (CAT-07): upload with purpose `catalog_image`, then link the file here.

export const addProductImageBodySchema = z.strictObject({ fileId: idSchema });
export const productImageParamsSchema = z.strictObject({ id: idSchema, imageId: idSchema });
/** Every image of the product, each exactly once, in the wanted order. */
export const productImageOrderBodySchema = z.strictObject({
  imageIds: z
    .array(idSchema)
    .min(1)
    .max(MAX_PRODUCT_IMAGES)
    .refine(unique, { error: "An image is listed twice" }),
});

// ---------------------------------------------------------------------------------------------
// Responses

export interface BarcodeDto {
  readonly id: string;
  readonly code: string;
  readonly kind: BarcodeKind;
  readonly packQtyMilli: number;
  readonly packId: string | null;
  readonly isPrimary: boolean;
  readonly isActive: boolean;
}

export interface PackDto {
  readonly id: string;
  readonly unit: { readonly id: string; readonly code: string; readonly name: string };
  readonly factorMilli: number;
  readonly isPurchaseDefault: boolean;
  readonly isActive: boolean;
}

export interface VariantBranchDto {
  readonly branchId: string;
  readonly isListed: boolean;
  /** The branch override, or null when the base price applies. */
  readonly overridePricePaisa: number | null;
  /** The price of the branch's price group (PRC-12), when it has one for this SKU. */
  readonly groupPricePaisa: number | null;
  /** Branch override, else group price, else base price. */
  readonly effectivePricePaisa: number;
  readonly minQtyMilli: number | null;
  readonly maxQtyMilli: number | null;
  readonly reorderQtyMilli: number | null;
  /** INV-11. Always set by the API. */
  readonly legalMaxQtyMilli?: number | null;
  readonly onHandMilli: number;
  readonly updatedAt: string | null;
}

/** Average and last purchase cost in the acting branch; only with `cost.view`. */
export interface VariantCostDto {
  readonly branchId: string;
  readonly avgCostPaisa: number;
  readonly lastCostPaisa: number | null;
}

export interface VariantDto {
  readonly id: string;
  readonly productId: string;
  readonly sku: string;
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly mrpPaisa: number | null;
  readonly pricePaisa: number;
  readonly isDefault: boolean;
  readonly status: ProductStatus;
  readonly sortOrder: number;
  /** CAT-21: units inside one sold unit (cigarettes per pack). Always set by the API. */
  readonly contentCount?: number | null;
  /** CAT-06: code printed on scale labels. Always set by the API. */
  readonly scaleCode?: string | null;
  /** 7.X2 (D-162): the product's Bangla name for shelf labels. Always set by the API. */
  readonly productNameBn?: string | null;
  readonly barcodes: readonly BarcodeDto[];
  readonly packs: readonly PackDto[];
  /** Present when the request names a branch (`X-Branch-Id`). */
  readonly branch?: VariantBranchDto;
  readonly cost?: VariantCostDto;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProductImageDto {
  readonly id: string;
  readonly fileId: string;
  readonly url: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly sortOrder: number;
}

export interface ProductDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly category: CategoryRefDto;
  readonly brand: { readonly id: string; readonly name: string } | null;
  readonly description: string | null;
  readonly baseUnit: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly allowsFraction: boolean;
  };
  readonly saleType: SaleType;
  readonly vatRateBp: number;
  readonly hsCode: string | null;
  readonly trackExpiry: boolean;
  readonly shelfLifeDays: number | null;
  /** CAT-15. Always set by the API. */
  readonly trackSerial?: boolean;
  /** CAT-15: months of warranty a sale gives. Always set by the API. */
  readonly warrantyMonths?: number | null;
  readonly status: ProductStatus;
  readonly statusReason: string | null;
  readonly isOnline: boolean;
  readonly bstiLicenceNo: string | null;
  readonly countryOfOrigin: string | null;
  readonly importer: string | null;
  readonly ingredients: string | null;
  readonly allergens: string | null;
  readonly storageCondition: StorageCondition | null;
  readonly storageInstructions: string | null;
  readonly bfsaNo: string | null;
  readonly bfsaValidUntil: string | null;
  readonly restrictedClass: RestrictedClass | null;
  /** 7.X1: medicine details, null for other goods. Always set by the API. */
  readonly drug?: DrugInfoDto | null;
  /** 7.X2: Bangla name for labels. Always set by the API. */
  readonly nameBn?: string | null;
  /** PRC-17. Always set by the API. */
  readonly promotionExcluded?: boolean;
  /** VAT-17. Always set by the API. */
  readonly vatExempt?: boolean;
  /** CAT-23 (D-190). Always set by the API. */
  readonly courierSafe?: boolean;
  readonly courierHazards?: readonly CourierHazard[];
  /** CAT-23: why it may not go by courier under the shop's settings; empty = it may. */
  readonly courierBlockedBy?: readonly CourierBlockReason[];
  readonly searchAliases: readonly string[];
  readonly variants: readonly VariantDto[];
  readonly images: readonly ProductImageDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProductListItemDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly category: CategoryRefDto;
  readonly brand: { readonly id: string; readonly name: string } | null;
  readonly saleType: SaleType;
  readonly status: ProductStatus;
  readonly isOnline: boolean;
  readonly vatRateBp: number;
  readonly restrictedClass: RestrictedClass | null;
  /** VAT-17. Always set by the API. */
  readonly vatExempt?: boolean;
  readonly variantCount: number;
  readonly defaultVariant: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly pricePaisa: number;
    readonly mrpPaisa: number | null;
    readonly barcode: string | null;
  } | null;
  readonly image: { readonly url: string } | null;
  /** Medicine details when the product is a drug (D-161, an Rx badge). Always set by the API. */
  readonly drug?: DrugInfoDto | null;
  /** CAT-23 (D-190): why it may not go by courier, for the caller's branch. Always set by the API. */
  readonly courierBlockedBy?: readonly CourierBlockReason[];
  readonly updatedAt: string;
}

export interface CatalogSearchResultDto {
  readonly variantId: string;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly variantName: string;
  readonly matchedBy: "barcode" | "sku" | "name";
  /** The barcode that matched, and how many units one scan of it sells. */
  readonly barcode: string | null;
  readonly packQtyMilli: number;
  readonly saleType: SaleType;
  readonly unitCode: string;
  readonly status: ProductStatus;
  readonly sellable: boolean;
  readonly vatRateBp: number;
  readonly mrpPaisa: number | null;
  /** Effective price in the acting branch (base price without one). */
  readonly pricePaisa: number;
  /** Stock in the acting branch; only with `stock.view`. */
  readonly onHandMilli?: number;
}

// ---------------------------------------------------------------------------------------------
// Bundles (CAT-09): a bundle SKU is sold as one line; its components leave stock.

export const MAX_BUNDLE_COMPONENTS = 20;

export const bundleComponentSchema = z.strictObject({
  variantId: idSchema,
  /** Component units in one bundle (milli-units of the component's unit). */
  qtyMilli: positiveMilliQtySchema,
});
export type BundleComponentInput = z.output<typeof bundleComponentSchema>;

/** Replaces a bundle's components. An empty list makes the SKU an ordinary stocked SKU again. */
export const setBundleBodySchema = z.strictObject({
  components: z
    .array(bundleComponentSchema)
    .max(MAX_BUNDLE_COMPONENTS)
    .refine((list) => new Set(list.map((c) => c.variantId)).size === list.length, {
      error: "A component is listed twice",
    })
    .refine((list) => list.length !== 1, {
      error: "A bundle has at least two components (use a pack unit for several of one item)",
    }),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});
export type SetBundleBody = z.input<typeof setBundleBodySchema>;

export interface BundleComponentDto {
  readonly variant: {
    readonly id: string;
    readonly sku: string;
    readonly name: string;
    readonly unitCode: string;
    readonly pricePaisa: number;
  };
  readonly qtyMilli: number;
}

export interface BundleDto {
  readonly variantId: string;
  readonly isBundle: boolean;
  readonly components: readonly BundleComponentDto[];
  /** Σ component base price × quantity: what the parts cost one by one (the saving shown). */
  readonly componentsValuePaisa: number;
  /** The bundle's own base price. */
  readonly pricePaisa: number;
  readonly updatedAt: string | null;
}

/** CAT-24: a scan at receiving or the counter, read on the server (GS1 2D codes included). */
export const resolveScanBodySchema = z.strictObject({
  /** The raw scan: a barcode, a GS1 element string (FNC1 as GS, \u001d) or a Digital Link URL. */
  code: z.string().min(1).max(500),
});

export interface ResolvedScanDto {
  /** The SKU the code stands for, or null when no SKU has it. */
  readonly match: CatalogSearchResultDto | null;
  /** What a GS1 code carried (batch, expiry, serial…), or null for a plain barcode. */
  readonly gs1: {
    readonly gtin: string | null;
    readonly batch: string | null;
    readonly expiryDate: string | null;
    readonly bestBeforeDate: string | null;
    readonly productionDate: string | null;
    readonly serial: string | null;
    readonly netWeightMilli: number | null;
    readonly pricePaisa: number | null;
    readonly count: number | null;
  } | null;
}
