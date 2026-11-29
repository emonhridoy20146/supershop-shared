/**
 * Bulk import and export (CAT-11, INV-10): a CSV or XLSX file is validated row by row into a
 * preview; nothing changes until the preview is committed. Money in files is written in taka
 * ("125.50"), quantities in units ("2.5"), rates in percent ("15").
 */
import { z } from "zod";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import { idSchema } from "./common";

export const IMPORT_TYPES = ["products", "opening_stock"] as const;
export type ImportType = (typeof IMPORT_TYPES)[number];
export const IMPORT_STATUSES = ["preview", "committed", "discarded"] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];
export const IMPORT_FORMATS = ["csv", "xlsx"] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];

export const MAX_IMPORT_ROWS: Readonly<Record<ImportType, number>> = {
  products: 5000,
  opening_stock: 20_000,
};
/** A preview must be committed within this many hours. */
export const IMPORT_PREVIEW_HOURS = 24;
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;

export interface ImportColumn {
  readonly key: string;
  readonly label: string;
  readonly required: boolean;
  readonly description: string;
}

/** Columns of the product file. Rows with an existing SKU update it; others create products. */
export const PRODUCT_IMPORT_COLUMNS: readonly ImportColumn[] = [
  {
    key: "sku",
    label: "SKU",
    required: false,
    description: "Existing SKU to update; empty creates a new one",
  },
  {
    key: "product_name",
    label: "Product name",
    required: true,
    description: "Rows with the same product name and category become variants of one product",
  },
  {
    key: "variant_name",
    label: "Variant name",
    required: false,
    description: "e.g. 1 kg; defaults to the product name",
  },
  {
    key: "category",
    label: "Category",
    required: true,
    description: "Path such as Grocery > Rice > Aromatic; missing categories are created",
  },
  { key: "brand", label: "Brand", required: false, description: "Created when missing" },
  { key: "unit", label: "Unit", required: true, description: "Unit code: pc, kg, g, l, ml …" },
  {
    key: "sale_type",
    label: "Sale type",
    required: false,
    description: "piece, weight or volume; derived from the unit when empty",
  },
  {
    key: "vat_rate",
    label: "VAT %",
    required: false,
    description: "e.g. 15 or 7.5; the business default when empty",
  },
  { key: "mrp", label: "MRP (Tk)", required: false, description: "Printed maximum retail price" },
  {
    key: "price",
    label: "Price (Tk)",
    required: true,
    description: "Selling price, VAT included; never above the MRP",
  },
  {
    key: "barcodes",
    label: "Barcodes",
    required: false,
    description: "One or more, separated by |",
  },
  { key: "track_expiry", label: "Track expiry", required: false, description: "yes or no" },
  {
    key: "shelf_life_days",
    label: "Shelf life (days)",
    required: false,
    description: "Whole days",
  },
  { key: "hs_code", label: "HS code", required: false, description: "4 to 10 digits" },
  {
    key: "online",
    label: "Online",
    required: false,
    description: "yes or no: shown in the online store",
  },
  {
    key: "country_of_origin",
    label: "Country of origin",
    required: false,
    description: "Two-letter code, e.g. BD",
  },
  { key: "bsti_licence_no", label: "BSTI licence no.", required: false, description: "" },
  {
    key: "storage_condition",
    label: "Storage",
    required: false,
    description: "ambient, cool_dry, chilled or frozen",
  },
  {
    key: "bfsa_no",
    label: "BFSA reg. no.",
    required: false,
    description: "Food registration number printed on packs",
  },
  {
    key: "bfsa_valid_until",
    label: "BFSA valid until",
    required: false,
    description: "YYYY-MM-DD",
  },
  {
    key: "restricted_class",
    label: "Restricted class",
    required: false,
    description: "tobacco, infant_formula or banned_packaging",
  },
  {
    key: "search_aliases",
    label: "Search words",
    required: false,
    description: "Other names that find the product, separated by |",
  },
];

/** Columns of the opening-stock file (one branch per file: the acting branch). */
export const OPENING_STOCK_IMPORT_COLUMNS: readonly ImportColumn[] = [
  {
    key: "sku",
    label: "SKU",
    required: false,
    description: "SKU or barcode identifies the product",
  },
  { key: "barcode", label: "Barcode", required: false, description: "Used when the SKU is empty" },
  {
    key: "location",
    label: "Location",
    required: false,
    description: "Location code; the sales floor when empty",
  },
  { key: "qty", label: "Quantity", required: true, description: "Units, e.g. 12 or 2.5" },
  { key: "unit_cost", label: "Unit cost (Tk)", required: true, description: "Cost per unit" },
  { key: "batch_no", label: "Batch no.", required: false, description: "" },
  {
    key: "expiry_date",
    label: "Expiry date",
    required: false,
    description: "YYYY-MM-DD; required for expiry-tracked products",
  },
  { key: "mrp", label: "Batch MRP (Tk)", required: false, description: "" },
];

export const IMPORT_COLUMNS: Readonly<Record<ImportType, readonly ImportColumn[]>> = {
  products: PRODUCT_IMPORT_COLUMNS,
  opening_stock: OPENING_STOCK_IMPORT_COLUMNS,
};

/** Multipart field next to the file. */
export const importUploadBodySchema = z.strictObject({ type: z.enum(IMPORT_TYPES) });

export const commitImportBodySchema = z.strictObject({
  /** Import the valid rows and leave the invalid ones out (otherwise any error blocks). */
  skipInvalid: z.boolean().default(false),
});

export const importListQuerySchema = z.strictObject({
  type: z.enum(IMPORT_TYPES).optional(),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const productExportQuerySchema = z.strictObject({
  format: z.enum(IMPORT_FORMATS).default("xlsx"),
  status: z.enum(["active", "discontinued", "blocked", "all"]).default("all"),
  categoryId: idSchema.optional(),
});

export const importTemplateParamsSchema = z.strictObject({ type: z.enum(IMPORT_TYPES) });
export const importTemplateQuerySchema = z.strictObject({
  format: z.enum(IMPORT_FORMATS).default("xlsx"),
});

export interface ImportRowError {
  /** Row number in the file (the header is row 1). */
  readonly row: number;
  readonly column: string | null;
  readonly message: string;
}

export interface ImportJobDto {
  readonly id: string;
  readonly type: ImportType;
  readonly status: ImportStatus;
  readonly fileName: string | null;
  readonly branch: BranchRefDto | null;
  readonly rowCount: number;
  readonly validCount: number;
  readonly errorCount: number;
  /** The first 500 problems. */
  readonly errors: readonly ImportRowError[];
  /** What committing will do (or did): e.g. `{ productsCreated: 12, variantsUpdated: 3 }`. */
  readonly summary: Readonly<Record<string, number>>;
  readonly expiresAt: string;
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
  readonly committedBy: UserRefDto | null;
  readonly committedAt: string | null;
}
