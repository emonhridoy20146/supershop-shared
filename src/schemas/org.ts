/** Requests and responses of the organisation module (ORG-01, 02, 03, 05, 08, 10, 11, 12, 15). */
import { z } from "zod";
import { geoPointSchema, type GeoPoint } from "../geo";
import { DOCUMENT_TYPES, SERIES_PREFIX_PATTERN, type DocumentType } from "../numbering";
import type { SettingGroup } from "../settings";
import { SENSITIVE_SITES, type SensitiveSite } from "./catalog";
import { emailSchema } from "./credentials";
import { BRANCH_TYPES, type BranchType } from "./warehouse";
import {
  activeFilterSchema,
  basisPointsSchema,
  bdPhoneSchema,
  businessDateSchema,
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
    /** ONL-34: Digital Business Identity number (online sellers). */
    dbid: nullableTextSchema(50).optional(),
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
  /** ONL-34. Always set by the API. */
  readonly dbid?: string | null;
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

// Branch profile (ORG-10) ---------------------------------------------------------------------

export const BRANCH_FORMATS = [
  "hypermarket",
  "supermarket",
  "mini_market",
  "express",
  "cash_and_carry",
] as const;
export type BranchFormat = (typeof BRANCH_FORMATS)[number];
export const BRANCH_FORMAT_LABELS: Readonly<Record<BranchFormat, string>> = {
  hypermarket: "Hypermarket",
  supermarket: "Supermarket",
  mini_market: "Mini market",
  express: "Express / convenience",
  cash_and_carry: "Cash and carry",
};

export const BRANCH_SIZE_CLASSES = ["small", "medium", "large", "extra_large"] as const;
export type BranchSizeClass = (typeof BRANCH_SIZE_CLASSES)[number];
export const BRANCH_SIZE_CLASS_LABELS: Readonly<Record<BranchSizeClass, string>> = {
  small: "Small",
  medium: "Medium",
  large: "Large",
  extra_large: "Extra large",
};

/** Planned staff per position for one branch (used by rosters in phase 6). */
export const staffingTemplateSchema = z
  .array(
    z.strictObject({
      position: textSchema(60),
      headcount: z.int().min(0).max(1000),
    }),
  )
  .max(40)
  .refine((rows) => new Set(rows.map((row) => row.position.toLowerCase())).size === rows.length, {
    error: "A position is listed twice",
  });
export type StaffingTemplate = z.output<typeof staffingTemplateSchema>;

// Branch VAT fields (ORG-12) ------------------------------------------------------------------

/**
 * `central`: the branch is a unit under the business BIN (13-digit BIN = central BIN + unit
 * suffix). `unit`: the branch is registered on its own BIN.
 */
export const VAT_REGISTRATION_TYPES = ["central", "unit"] as const;
export type VatRegistrationType = (typeof VAT_REGISTRATION_TYPES)[number];
export const VAT_REGISTRATION_TYPE_LABELS: Readonly<Record<VatRegistrationType, string>> = {
  central: "Central registration (unit of the business BIN)",
  unit: "Unit registration (own BIN)",
};

/** Prefix of the branch's invoice numbers (Mushak-6.3 serial); applied to its counters' series. */
export const invoicePrefixSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(SERIES_PREFIX_PATTERN, { error: "Use up to 6 letters or digits" });

// Shop closing hour (ORG-15) ------------------------------------------------------------------

/**
 * Shops close by 8 pm (Bangladesh Labour Act 2006 s. 114) unless the government exempts them by
 * gazette notification. Opening hours past this time without a valid exemption are a breach.
 */
export const SHOP_CLOSING_TIME = "20:00";

export type ClosingRuleStatus = "compliant" | "exempt" | "breach";

export interface ClosingRuleInput {
  readonly openingHours: readonly { closed: boolean; closes: string | null }[];
  readonly closingRuleExempt: boolean;
  readonly closingRuleExemptUntil: string | null;
}

/** Whether a branch keeps the closing-hour rule on `today` (a business date). */
export function closingRuleStatus(branch: ClosingRuleInput, today: string): ClosingRuleStatus {
  const exemptionValid =
    branch.closingRuleExempt &&
    (branch.closingRuleExemptUntil === null || branch.closingRuleExemptUntil >= today);
  if (exemptionValid) return "exempt";
  const lateDay = branch.openingHours.some(
    (day) => !day.closed && day.closes !== null && day.closes > SHOP_CLOSING_TIME,
  );
  return lateDay ? "breach" : "compliant";
}

const branchProfileShape = {
  regionId: idSchema.nullable(),
  format: z.enum(BRANCH_FORMATS).nullable(),
  sizeClass: z.enum(BRANCH_SIZE_CLASSES).nullable(),
  sellingAreaSqft: z.int().min(1).max(10_000_000).nullable(),
  hasFreshSection: z.boolean(),
  counterCount: z.int().min(0).max(200),
  staffingTemplate: staffingTemplateSchema,
  bin: binSchema.nullable(),
  vatRegistrationType: z.enum(VAT_REGISTRATION_TYPES).nullable(),
  vatRegisteredAddress: nullableTextSchema(500),
  invoicePrefix: invoicePrefixSchema,
  closingRuleExempt: z.boolean(),
  closingRuleExemptionRef: nullableTextSchema(200),
  closingRuleExemptUntil: businessDateSchema.nullable(),
  /** CAT-21: the branch is near a school, hospital or playground, so it sells no tobacco. */
  nearSensitiveSite: z.enum(SENSITIVE_SITES).nullable(),
};

/** Rules across fields, checked on the stored result of a create or an update. */
export interface BranchLegalFields {
  readonly bin: string | null;
  readonly vatRegistrationType: VatRegistrationType | null;
  readonly closingRuleExempt: boolean;
  readonly closingRuleExemptionRef: string | null;
}

export function branchLegalIssues(branch: BranchLegalFields): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = [];
  if (branch.vatRegistrationType === "unit" && branch.bin === null) {
    issues.push({ path: "bin", message: "A branch with its own VAT registration needs its BIN" });
  }
  if (branch.closingRuleExempt && branch.closingRuleExemptionRef === null) {
    issues.push({
      path: "closingRuleExemptionRef",
      message: "Give the gazette notification that exempts this branch",
    });
  }
  return issues;
}

export const createBranchBodySchema = z
  .strictObject({
    id: idSchema,
    code: branchCodeSchema,
    name: textSchema(120),
    /** WMS-01: a warehouse (DC) holds stock but has no tills. */
    type: z.enum(BRANCH_TYPES).default("store"),
    address: nullableTextSchema(500).default(null),
    phone: bdPhoneSchema.nullable().default(null),
    email: emailSchema.nullable().default(null),
    openingHours: openingHoursSchema.default([]),
    regionId: branchProfileShape.regionId.default(null),
    format: branchProfileShape.format.default(null),
    sizeClass: branchProfileShape.sizeClass.default(null),
    sellingAreaSqft: branchProfileShape.sellingAreaSqft.default(null),
    hasFreshSection: branchProfileShape.hasFreshSection.default(false),
    counterCount: branchProfileShape.counterCount.default(0),
    staffingTemplate: branchProfileShape.staffingTemplate.default([]),
    bin: branchProfileShape.bin.default(null),
    vatRegistrationType: branchProfileShape.vatRegistrationType.default(null),
    vatRegisteredAddress: branchProfileShape.vatRegisteredAddress.default(null),
    invoicePrefix: branchProfileShape.invoicePrefix.default(""),
    closingRuleExempt: branchProfileShape.closingRuleExempt.default(false),
    closingRuleExemptionRef: branchProfileShape.closingRuleExemptionRef.default(null),
    closingRuleExemptUntil: branchProfileShape.closingRuleExemptUntil.default(null),
    nearSensitiveSite: branchProfileShape.nearSensitiveSite.default(null),
    /** INT-11 (D-171): where the branch is on the map (delivery distance, courier pickup). */
    location: geoPointSchema.nullable().default(null),
    /** ORG-13: the legal entity the branch trades under; default: the main entity. */
    legalEntityId: idSchema.optional(),
  })
  .superRefine((body, ctx) => {
    for (const issue of branchLegalIssues(body)) {
      ctx.addIssue({ code: "custom", message: issue.message, path: [issue.path] });
    }
  });
export type CreateBranchBody = z.input<typeof createBranchBodySchema>;

export const updateBranchBodySchema = z
  .strictObject({
    name: textSchema(120).optional(),
    type: z.enum(BRANCH_TYPES).optional(),
    address: nullableTextSchema(500).optional(),
    phone: bdPhoneSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
    openingHours: openingHoursSchema.optional(),
    regionId: branchProfileShape.regionId.optional(),
    format: branchProfileShape.format.optional(),
    sizeClass: branchProfileShape.sizeClass.optional(),
    sellingAreaSqft: branchProfileShape.sellingAreaSqft.optional(),
    hasFreshSection: branchProfileShape.hasFreshSection.optional(),
    counterCount: branchProfileShape.counterCount.optional(),
    staffingTemplate: branchProfileShape.staffingTemplate.optional(),
    bin: branchProfileShape.bin.optional(),
    vatRegistrationType: branchProfileShape.vatRegistrationType.optional(),
    vatRegisteredAddress: branchProfileShape.vatRegisteredAddress.optional(),
    invoicePrefix: branchProfileShape.invoicePrefix.optional(),
    closingRuleExempt: branchProfileShape.closingRuleExempt.optional(),
    closingRuleExemptionRef: branchProfileShape.closingRuleExemptionRef.optional(),
    closingRuleExemptUntil: branchProfileShape.closingRuleExemptUntil.optional(),
    nearSensitiveSite: branchProfileShape.nearSensitiveSite.optional(),
    location: geoPointSchema.nullable().optional(),
    /** ORG-13: only while the branch has no sales, receipts or transfers. */
    legalEntityId: idSchema.optional(),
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
  filters: {
    status: activeFilterSchema,
    /** Branches of this region and of every region below it (ORG-11). */
    regionId: idSchema.optional(),
    /** WMS-01 */
    type: z.enum(BRANCH_TYPES).optional(),
    /** ORG-13 */
    legalEntityId: idSchema.optional(),
  },
});
export type BranchListQuery = z.input<typeof branchListQuerySchema>;

export interface RegionRefDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface BranchClosingRuleDto {
  /** The legal closing time the branch is held to. */
  readonly closesBy: string;
  readonly exempt: boolean;
  readonly exemptionRef: string | null;
  readonly exemptUntil: string | null;
  /** Today's state: an expired exemption no longer counts. */
  readonly status: ClosingRuleStatus;
}

export interface BranchDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  /** WMS-01: `warehouse` holds stock but has no tills. Always set by the API. */
  readonly type?: BranchType;
  readonly address: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly openingHours: OpeningHours;
  readonly isActive: boolean;
  readonly terminalCount: number;
  readonly region: RegionRefDto | null;
  readonly format: BranchFormat | null;
  readonly sizeClass: BranchSizeClass | null;
  readonly sellingAreaSqft: number | null;
  readonly hasFreshSection: boolean;
  /** Checkout counters the branch is laid out for (terminals are the registered devices). */
  readonly counterCount: number;
  readonly staffingTemplate: StaffingTemplate;
  readonly bin: string | null;
  readonly vatRegistrationType: VatRegistrationType | null;
  /** The registered address printed on the branch's Mushak-6.3 invoices. */
  readonly vatRegisteredAddress: string | null;
  readonly invoicePrefix: string;
  readonly closingRule: BranchClosingRuleDto;
  /** CAT-21: near a school, hospital or playground (no tobacco sales). Always set by the API. */
  readonly nearSensitiveSite?: SensitiveSite | null;
  /** ORG-13: the legal entity the branch trades under. Always set by the API. */
  readonly legalEntity?: LegalEntityRefDto;
  /** INT-11 (D-171). Always set by the API. */
  readonly location?: GeoPoint | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Regions (ORG-11): a tree of areas that groups branches for price groups, reports and access.

export const MAX_REGION_DEPTH = 3;

export const regionCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,8}$/, { error: "Use 2 to 8 letters or digits" });

export const createRegionBodySchema = z.strictObject({
  id: idSchema,
  code: regionCodeSchema,
  name: textSchema(80),
  description: nullableTextSchema(300).default(null),
  parentId: idSchema.nullable().default(null),
});
export type CreateRegionBody = z.input<typeof createRegionBodySchema>;

export const updateRegionBodySchema = z
  .strictObject({
    name: textSchema(80).optional(),
    description: nullableTextSchema(300).optional(),
    parentId: idSchema.nullable().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateRegionBody = z.input<typeof updateRegionBodySchema>;

export const regionListQuerySchema = listQuerySchema({
  sort: ["code", "name", "createdAt"],
  defaultSort: "name",
  filters: {
    status: activeFilterSchema,
    /** Direct children of this region; `root` for top-level regions. */
    parentId: z.union([idSchema, z.literal("root")]).optional(),
  },
});
export type RegionListQuery = z.input<typeof regionListQuerySchema>;

export interface RegionDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly parent: RegionRefDto | null;
  /** Names from the top-level region down to this one. */
  readonly path: readonly string[];
  readonly depth: number;
  readonly isActive: boolean;
  /** Active branches in this region and below it, among those the viewer may see. */
  readonly branchCount: number;
  readonly childCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

// ---------------------------------------------------------------------------------------------
// Terminals

export const TERMINAL_TYPES = ["web", "desktop"] as const;
export type TerminalType = (typeof TERMINAL_TYPES)[number];
/**
 * Every terminal type stored. `online`: the one virtual counter per branch whose invoice series
 * and hash chain online orders are billed in when packed (D-122); made by the API, never listed
 * among the counters or chosen by a client.
 */
export const TERMINAL_TYPE_VALUES = [...TERMINAL_TYPES, "online"] as const;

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
    /** Only forward, in the current fiscal year: numbers are never reused (docs/07-business-rules.md §6). */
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
  /** Next number in the current fiscal year (`fiscalYear`); the counter restarts each year. */
  readonly nextNumber: number;
  readonly padding: number;
  /** What the next number will look like today. */
  readonly preview: string;
  /** The fiscal year `nextNumber` belongs to (ORG-16). Always set by the API. */
  readonly fiscalYear?: {
    readonly code: string;
    readonly label: string;
    readonly startsOn: string;
    readonly endsOn: string;
  };
  readonly updatedAt: string;
}

export const documentTypeSchema = z.enum(DOCUMENT_TYPES);

// ---------------------------------------------------------------------------------------------
// Legal entities (ORG-13, D-146): companies of one owner, each with its own BIN and VAT route.
// Every branch belongs to one. The main entity's identity is the business profile.

export const legalEntityCodeSchema = regionCodeSchema;

export const createLegalEntityBodySchema = z.strictObject({
  id: idSchema,
  code: legalEntityCodeSchema,
  /** The trading name printed on receipts. */
  name: textSchema(120),
  legalName: nullableTextSchema(160).default(null),
  bin: binSchema.nullable().default(null),
  tin: tinSchema.nullable().default(null),
  tradeLicenceNo: nullableTextSchema(60).default(null),
  address: nullableTextSchema(500).default(null),
  phone: bdPhoneSchema.nullable().default(null),
  /** Registered for VAT (standard VAT); otherwise sales carry no VAT. */
  vatRegistered: z.boolean().default(false),
});
export type CreateLegalEntityBody = z.input<typeof createLegalEntityBodySchema>;

export const updateLegalEntityBodySchema = z
  .strictObject({
    name: textSchema(120).optional(),
    legalName: nullableTextSchema(160).optional(),
    bin: binSchema.nullable().optional(),
    tin: tinSchema.nullable().optional(),
    tradeLicenceNo: nullableTextSchema(60).optional(),
    address: nullableTextSchema(500).optional(),
    phone: bdPhoneSchema.nullable().optional(),
    vatRegistered: z.boolean().optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });
export type UpdateLegalEntityBody = z.input<typeof updateLegalEntityBodySchema>;

export interface LegalEntityRefDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface LegalEntityDto extends LegalEntityRefDto {
  readonly legalName: string | null;
  readonly bin: string | null;
  readonly tin: string | null;
  readonly tradeLicenceNo: string | null;
  readonly address: string | null;
  readonly phone: string | null;
  readonly vatRegistered: boolean;
  /** The main entity: its identity is the business profile and is edited there. */
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly branchCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}
