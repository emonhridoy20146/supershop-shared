/**
 * Zod-free constants of `schemas/catalog.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/catalog.ts` re-exports them.
 */
import type {
  CourierAllowableReason,
  CourierBlockReason,
  CourierHazard,
  ProductStatus,
  RestrictedClass,
  SaleType,
  SensitiveSite,
  StorageCondition,
} from "../schemas/catalog";

export const SALE_TYPES = ["piece", "weight", "volume"] as const;

export const SALE_TYPE_LABELS: Readonly<Record<SaleType, string>> = {
  piece: "By the piece",
  weight: "By weight",
  volume: "By volume",
};

/** CAT-13: discontinued = no more purchasing; blocked = no selling. */
export const PRODUCT_STATUSES = ["active", "discontinued", "blocked"] as const;

export const PRODUCT_STATUS_LABELS: Readonly<Record<ProductStatus, string>> = {
  active: "Active",
  discontinued: "Discontinued (no purchasing)",
  blocked: "Blocked (no selling)",
};

export const BARCODE_KINDS = ["ean13", "ean8", "upca", "inhouse", "other"] as const;

export const STORAGE_CONDITIONS = ["ambient", "cool_dry", "chilled", "frozen"] as const;

export const STORAGE_CONDITION_LABELS: Readonly<Record<StorageCondition, string>> = {
  ambient: "Room temperature",
  cool_dry: "Cool and dry place",
  chilled: "Chilled (2–8 °C)",
  frozen: "Frozen (−18 °C or colder)",
};

/** CAT-23 (D-190): packaging a courier will not carry safely. Stored values. */
export const COURIER_HAZARDS = ["liquid", "glass"] as const;

export const COURIER_HAZARD_LABELS: Readonly<Record<CourierHazard, string>> = {
  liquid: "Liquid",
  glass: "Glass",
};

/** Why an item may not go by courier: its packaging, its cold chain, or the manual flag. */
export const COURIER_BLOCK_REASONS = ["liquid", "glass", "chilled", "frozen", "flagged"] as const;

export const COURIER_BLOCK_REASON_LABELS: Readonly<Record<CourierBlockReason, string>> = {
  liquid: "Liquid",
  glass: "Glass",
  chilled: "Chilled",
  frozen: "Frozen",
  flagged: "Marked not courier-safe",
};

/** Reasons a shop may allow (a cold-chain courier, sturdy packing); `flagged` never is. */
export const COURIER_ALLOWABLE_REASONS = ["liquid", "glass", "chilled", "frozen"] as const;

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

/**
 * Legally restricted product classes (CAT-20). They drive rules elsewhere: banned packaging cannot
 * be ordered or received (CAT-22); tobacco and infant formula rules follow at the POS (CAT-21),
 * in promotions and in the online store.
 */
export const RESTRICTED_CLASSES = ["tobacco", "infant_formula", "banned_packaging"] as const;

/** Places near which a branch may not sell tobacco (CAT-21). */
export const SENSITIVE_SITES = ["school", "hospital", "playground"] as const;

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

// ---------------------------------------------------------------------------------------------
// Bundles (CAT-09): a bundle SKU is sold as one line; its components leave stock.

export const MAX_BUNDLE_COMPONENTS = 20;
