/**
 * Bulk import and export (CAT-11, INV-10): a CSV or XLSX file is validated row by row into a
 * preview; nothing changes until the preview is committed. Money in files is written in taka
 * ("125.50"), quantities in units ("2.5"), rates in percent ("15").
 */
import { z } from "zod";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import { idSchema } from "./common";
import { IMPORT_FORMATS, IMPORT_TYPES, type IMPORT_STATUSES } from "../constants/imports";
export {
  IMPORT_COLUMNS,
  IMPORT_FORMATS,
  IMPORT_PREVIEW_HOURS,
  IMPORT_STATUSES,
  IMPORT_TYPES,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  OPENING_STOCK_IMPORT_COLUMNS,
  PRODUCT_IMPORT_COLUMNS,
} from "../constants/imports";
export type ImportType = (typeof IMPORT_TYPES)[number];
export type ImportStatus = (typeof IMPORT_STATUSES)[number];
export type ImportFormat = (typeof IMPORT_FORMATS)[number];

export interface ImportColumn {
  readonly key: string;
  readonly label: string;
  readonly required: boolean;
  readonly description: string;
}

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
