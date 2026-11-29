/** Requests and responses of the organisation module (ORG-01, 02, 03, 05, 08). */
import { z } from "zod";
import { DOCUMENT_TYPES, SERIES_PREFIX_PATTERN, type DocumentType } from "../numbering";
import type { SettingGroup } from "../settings";
import { emailSchema } from "./users";
import {
  activeFilterSchema,
  basisPointsSchema,
  bdPhoneSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  listQuerySchema,
  nullableTextSchema,
  textSchema,
} from "./common";

function digitsOnly(value: string): string {
  return value.replace(/[\s-]/g, "");
}

/** Business Identification Number: 9 digits, or 13 with the 4-digit unit suffix. */
export const binSchema = z
  .string()
  .trim()
  .transform(digitsOnly)
  .pipe(z.string().regex(/^\d{9}(\d{4})?$/, { error: "A BIN has 9 or 13 digits" }));

/** e-TIN: 12 digits. */
export const tinSchema = z
  .string()
  .trim()
  .transform(digitsOnly)
  .pipe(z.string().regex(/^\d{12}$/, { error: "A TIN has 12 digits" }));

export const websiteSchema = z
  .string()
  .trim()
  .max(200)
  .pipe(z.url({ protocol: /^https?$/, error: "Enter a web address starting with https://" }));

export const businessUpdateBodySchema = z
  .strictObject({
    name: textSchema(120).optional(),
    legalName: nullableTextSchema(200).optional(),
    logoFileId: idSchema.nullable().optional(),
    address: nullableTextSchema(500).optional(),
    phone: bdPhoneSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
    website: websiteSchema.nullable().optional(),
    bin: binSchema.nullable().optional(),
    tin: tinSchema.nullable().optional(),
    tradeLicenceNo: nullableTextSchema(50).optional(),
    vatRegistered: z.boolean().optional(),
    defaultVatRateBp: basisPointsSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type BusinessUpdateBody = z.input<typeof businessUpdateBodySchema>;

export interface FileRefDto {
  readonly id: string;
  readonly url: string;
}

export interface BusinessDto {
  readonly id: string;
  readonly name: string;
  readonly legalName: string | null;
  readonly logo: FileRefDto | null;
  readonly address: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly website: string | null;
  readonly bin: string | null;
  readonly tin: string | null;
  readonly tradeLicenceNo: string | null;
  readonly vatRegistered: boolean;
  readonly defaultVatRateBp: number;
  /** Shelf prices and MRP always include VAT (docs/07-business-rules.md §3). */
  readonly pricesIncludeVat: true;
  readonly fiscalYearStartMonth: number;
  readonly periodLockDate: string | null;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Branches

const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Use HH:MM (24-hour)" });

export const openingHoursDaySchema = z
  .strictObject({
    day: z.int().min(0).max(6),
    closed: z.boolean(),
    opens: timeOfDaySchema.nullable(),
    closes: timeOfDaySchema.nullable(),
  })
  .refine(
    (day) =>
      day.closed
        ? day.opens === null && day.closes === null
        : day.opens !== null && day.closes !== null && day.opens < day.closes,
    { error: "Give an opening time before the closing time, or mark the day closed" },
  );

/** Opening hours for the whole week (0 = Sunday … 6 = Saturday), or none set yet. */
export const openingHoursSchema = z
  .array(openingHoursDaySchema)
  .refine(
    (days) =>
      days.length === 0 || (days.length === 7 && new Set(days.map((d) => d.day)).size === 7),
    {
      error: "Give every day of the week exactly once",
    },
  );
export type OpeningHours = z.output<typeof openingHoursSchema>;

export const branchCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,4}$/, { error: "Use 2 to 4 letters or digits" });

export const createBranchBodySchema = z.strictObject({
  id: idSchema,
  code: branchCodeSchema,
  name: textSchema(120),
  address: nullableTextSchema(500).default(null),
  phone: bdPhoneSchema.nullable().default(null),
  email: emailSchema.nullable().default(null),
  openingHours: openingHoursSchema.default([]),
});
export type CreateBranchBody = z.input<typeof createBranchBodySchema>;

export const updateBranchBodySchema = z
  .strictObject({
    name: textSchema(120).optional(),
    address: nullableTextSchema(500).optional(),
    phone: bdPhoneSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
    openingHours: openingHoursSchema.optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateBranchBody = z.input<typeof updateBranchBodySchema>;

export const reasonBodySchema = z.strictObject({ reason: textSchema(500) });

export const branchListQuerySchema = listQuerySchema({
  sort: ["code", "name", "createdAt"],
  defaultSort: "code",
  filters: { status: activeFilterSchema },
});
export type BranchListQuery = z.input<typeof branchListQuerySchema>;

export interface BranchDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly address: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly openingHours: OpeningHours;
  readonly isActive: boolean;
  readonly terminalCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Terminals

export const TERMINAL_TYPES = ["web", "desktop"] as const;
export type TerminalType = (typeof TERMINAL_TYPES)[number];

export const terminalCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{1,4}$/, { error: "Use 1 to 4 letters or digits" });

export const createTerminalBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  code: terminalCodeSchema,
  name: textSchema(80),
  type: z.enum(TERMINAL_TYPES),
});
export type CreateTerminalBody = z.input<typeof createTerminalBodySchema>;

export const updateTerminalBodySchema = z.strictObject({
  name: textSchema(80),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});

export const terminalListQuerySchema = listQuerySchema({
  sort: ["code", "name", "lastSeenAt"],
  defaultSort: "code",
  filters: {
    status: activeFilterSchema,
    branchId: idSchema.optional(),
    type: z.enum(TERMINAL_TYPES).optional(),
  },
});
export type TerminalListQuery = z.input<typeof terminalListQuerySchema>;

export interface TerminalDto {
  readonly id: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly code: string;
  readonly name: string;
  readonly type: TerminalType;
  readonly isActive: boolean;
  /** A desktop terminal has been registered with a device key (phase 9). */
  readonly registered: boolean;
  readonly registeredAt: string | null;
  readonly lastSeenAt: string | null;
  readonly lastSyncAt: string | null;
  readonly appVersion: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Settings

export const settingsQuerySchema = z.strictObject({ branchId: idSchema.optional() });

export const updateSettingBodySchema = z.strictObject({
  /** Validated against the setting's own schema by the API. */
  value: z.unknown(),
  /** Set to override the value for one branch (when the setting allows it). */
  branchId: idSchema.optional(),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});

export const settingKeyParamSchema = z.strictObject({
  key: z.string().regex(/^[a-z]+\.[a-zA-Z]+$/, { error: "Unknown setting" }),
});

export interface SettingDto {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly group: SettingGroup;
  readonly branchOverride: boolean;
  /** The value in force for the requested scope. */
  readonly value: unknown;
  readonly source: "default" | "global" | "branch";
  readonly globalValue: unknown;
  readonly branchValue: unknown;
  readonly defaultValue: unknown;
  readonly updatedAt: string | null;
}

// ---------------------------------------------------------------------------------------------
// Number series

export const numberSeriesQuerySchema = z.strictObject({ branchId: idSchema.optional() });

export const updateNumberSeriesBodySchema = z
  .strictObject({
    prefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(SERIES_PREFIX_PATTERN, { error: "Use up to 6 letters or digits" })
      .optional(),
    /** Only forward: numbers are never reused (docs/07-business-rules.md §6). */
    nextNumber: z.int().min(1).max(9_999_999_999).optional(),
    padding: z.int().min(4).max(10).optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) =>
      body.prefix !== undefined || body.nextNumber !== undefined || body.padding !== undefined,
    { error: "Nothing to change" },
  );

export interface NumberSeriesDto {
  readonly id: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly terminal: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly docType: DocumentType;
  readonly prefix: string;
  readonly nextNumber: number;
  readonly padding: number;
  /** What the next number will look like today. */
  readonly preview: string;
  readonly updatedAt: string;
}

export const documentTypeSchema = z.enum(DOCUMENT_TYPES);
