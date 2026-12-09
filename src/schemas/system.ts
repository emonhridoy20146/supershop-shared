/**
 * Administration (task 8.2, D-230): the export of all master data (ADM-03) and the system health
 * page with its backup log (ADM-05).
 */
import { z } from "zod";
import { instantSchema } from "./common";
import type { TerminalType } from "./org";
import type { BranchRefDto } from "./purchasing";

// ADM-03: master data export -----------------------------------------------------------------

export const MASTER_DATA_AREAS = [
  "organisation",
  "people",
  "catalog",
  "pricing",
  "suppliers",
  "customers",
  "finance",
  "warehouse",
  "devices",
  "hr",
] as const;
export type MasterDataArea = (typeof MASTER_DATA_AREAS)[number];

export const MASTER_DATA_AREA_LABELS: Readonly<Record<MasterDataArea, string>> = {
  organisation: "Organisation and settings",
  people: "Users and roles",
  catalog: "Catalog",
  pricing: "Prices and promotions",
  suppliers: "Suppliers",
  customers: "Customers and credit",
  finance: "Finance",
  warehouse: "Warehouse and delivery",
  devices: "Devices and integrations",
  hr: "People (HR)",
};

/** Every master table the export covers, in workbook order. The key is the table's name. */
export const MASTER_DATA_TABLES = [
  { key: "business", area: "organisation", label: "Business profile" },
  { key: "business_addresses", area: "organisation", label: "Business addresses" },
  { key: "legal_entities", area: "organisation", label: "Legal entities" },
  { key: "regions", area: "organisation", label: "Regions" },
  { key: "branches", area: "organisation", label: "Branches" },
  { key: "terminals", area: "organisation", label: "Terminals" },
  { key: "settings", area: "organisation", label: "Settings" },
  { key: "number_series", area: "organisation", label: "Number series" },
  { key: "holidays", area: "organisation", label: "Holidays" },
  { key: "cost_centres", area: "organisation", label: "Cost centres" },
  { key: "feature_flags", area: "organisation", label: "Feature flags" },
  { key: "approval_rules", area: "organisation", label: "Approval rules" },
  { key: "task_templates", area: "organisation", label: "Task templates" },
  { key: "kpi_targets", area: "organisation", label: "KPI targets" },
  { key: "statutory_values", area: "organisation", label: "Statutory values" },
  { key: "sms_templates", area: "organisation", label: "SMS templates" },
  { key: "licences", area: "organisation", label: "Licences and permits" },
  { key: "users", area: "people", label: "Users" },
  { key: "roles", area: "people", label: "Roles" },
  { key: "role_permissions", area: "people", label: "Role permissions" },
  { key: "user_roles", area: "people", label: "User roles" },
  { key: "user_branches", area: "people", label: "User branches" },
  { key: "user_regions", area: "people", label: "User regions" },
  { key: "user_legal_entities", area: "people", label: "User legal entities" },
  { key: "categories", area: "catalog", label: "Categories" },
  { key: "brands", area: "catalog", label: "Brands" },
  { key: "units", area: "catalog", label: "Units" },
  { key: "products", area: "catalog", label: "Products" },
  { key: "variants", area: "catalog", label: "SKUs (variants)" },
  { key: "barcodes", area: "catalog", label: "Barcodes" },
  { key: "product_aliases", area: "catalog", label: "Product aliases" },
  { key: "variant_packs", area: "catalog", label: "Pack units" },
  { key: "bundle_components", area: "catalog", label: "Bundle components" },
  { key: "variant_branch", area: "catalog", label: "SKU per branch" },
  { key: "recipes", area: "catalog", label: "Recipes" },
  { key: "recipe_items", area: "catalog", label: "Recipe items" },
  { key: "price_lists", area: "pricing", label: "Price lists" },
  { key: "price_list_items", area: "pricing", label: "Price list items" },
  { key: "price_groups", area: "pricing", label: "Price groups" },
  { key: "price_group_prices", area: "pricing", label: "Price group prices" },
  { key: "price_group_regions", area: "pricing", label: "Price group regions" },
  { key: "price_tiers", area: "pricing", label: "Quantity price breaks" },
  { key: "government_prices", area: "pricing", label: "Government prices" },
  { key: "promotions", area: "pricing", label: "Promotions" },
  { key: "promotion_branches", area: "pricing", label: "Promotion branches" },
  { key: "promotion_targets", area: "pricing", label: "Promotion targets" },
  { key: "promotion_funders", area: "pricing", label: "Promotion funders" },
  { key: "coupons", area: "pricing", label: "Coupons" },
  { key: "commission_schemes", area: "pricing", label: "Commission schemes" },
  { key: "suppliers", area: "suppliers", label: "Suppliers" },
  { key: "supplier_accounts", area: "suppliers", label: "Supplier payout accounts" },
  { key: "supplier_products", area: "suppliers", label: "Supplier products" },
  { key: "supplier_terms", area: "suppliers", label: "Supplier terms" },
  { key: "supplier_price_lists", area: "suppliers", label: "Supplier price lists" },
  { key: "supplier_price_list_items", area: "suppliers", label: "Supplier price list items" },
  { key: "customers", area: "customers", label: "Customers" },
  { key: "customer_addresses", area: "customers", label: "Customer addresses" },
  { key: "customer_groups", area: "customers", label: "Customer groups" },
  { key: "tiers", area: "customers", label: "Membership tiers" },
  { key: "customer_tiers", area: "customers", label: "Customer tiers" },
  { key: "credit_accounts", area: "customers", label: "Credit accounts" },
  { key: "business_customers", area: "customers", label: "Business customers" },
  { key: "business_buyers", area: "customers", label: "Business buyers" },
  { key: "beats", area: "customers", label: "Sales beats" },
  { key: "accounts", area: "finance", label: "Chart of accounts" },
  { key: "cash_accounts", area: "finance", label: "Cash and bank accounts" },
  { key: "expense_categories", area: "finance", label: "Expense categories" },
  { key: "withholding_rules", area: "finance", label: "Withholding rules" },
  { key: "fiscal_years", area: "finance", label: "Fiscal years" },
  { key: "fixed_assets", area: "finance", label: "Fixed assets" },
  { key: "leases", area: "finance", label: "Leases" },
  { key: "loans", area: "finance", label: "Loans" },
  { key: "investors", area: "finance", label: "Investors" },
  { key: "investor_stores", area: "finance", label: "Investor stores" },
  { key: "locations", area: "warehouse", label: "Locations" },
  { key: "bins", area: "warehouse", label: "Bins" },
  { key: "delivery_zones", area: "warehouse", label: "Delivery zones" },
  { key: "delivery_slots", area: "warehouse", label: "Delivery slots" },
  { key: "vehicles", area: "warehouse", label: "Vehicles" },
  { key: "fiscal_devices", area: "devices", label: "Fiscal devices" },
  { key: "label_scales", area: "devices", label: "Label-printing scales" },
  { key: "weighing_scales", area: "devices", label: "Weighing scales" },
  { key: "signage_screens", area: "devices", label: "In-store screens" },
  { key: "shelf_cameras", area: "devices", label: "Shelf cameras" },
  { key: "cold_units", area: "devices", label: "Cold units" },
  { key: "webhook_endpoints", area: "devices", label: "Webhook endpoints" },
  { key: "api_keys", area: "devices", label: "API keys" },
  { key: "departments", area: "hr", label: "Departments" },
  { key: "designations", area: "hr", label: "Designations" },
  { key: "employees", area: "hr", label: "Employees" },
  { key: "salary_components", area: "hr", label: "Salary components" },
  { key: "salary_structures", area: "hr", label: "Salary structures" },
  { key: "leave_types", area: "hr", label: "Leave types" },
] as const satisfies readonly {
  readonly key: string;
  readonly area: MasterDataArea;
  readonly label: string;
}[];
export type MasterDataTable = (typeof MASTER_DATA_TABLES)[number]["key"];

const MASTER_DATA_TABLE_KEYS = MASTER_DATA_TABLES.map((table) => table.key) as [
  MasterDataTable,
  ...MasterDataTable[],
];

export const MASTER_DATA_EXPORT_FORMATS = ["xlsx", "csv"] as const;
export type MasterDataExportFormat = (typeof MASTER_DATA_EXPORT_FORMATS)[number];

/**
 * How identity and bank numbers (NID, bank and wallet account numbers) are written: `masked`
 * keeps the last four characters; `full` writes them whole and is recorded in the audit row.
 */
export const MASTER_DATA_PERSONAL_MODES = ["masked", "full"] as const;
export type MasterDataPersonalMode = (typeof MASTER_DATA_PERSONAL_MODES)[number];

export const masterDataExportQuerySchema = z
  .strictObject({
    format: z.enum(MASTER_DATA_EXPORT_FORMATS).default("xlsx"),
    /** Comma-separated table keys; every master table when left out. */
    tables: z
      .string()
      .optional()
      .transform((value) => (value ? [...new Set(value.split(",").filter(Boolean))] : undefined))
      .pipe(z.array(z.enum(MASTER_DATA_TABLE_KEYS)).min(1).optional()),
    personal: z.enum(MASTER_DATA_PERSONAL_MODES).default("masked"),
  })
  .refine((query) => query.format === "xlsx" || query.tables?.length === 1, {
    error: "A CSV file holds one table; choose exactly one",
    path: ["tables"],
  });
export type MasterDataExportQuery = z.output<typeof masterDataExportQuerySchema>;

export interface MasterDataTableDto {
  readonly key: MasterDataTable;
  readonly area: MasterDataArea;
  readonly label: string;
  readonly rows: number;
}

// ADM-05: system health and the backup log ---------------------------------------------------

export const BACKUP_KINDS = ["backup", "restore_test"] as const;
export type BackupKind = (typeof BACKUP_KINDS)[number];
export const BACKUP_KIND_LABELS: Readonly<Record<BackupKind, string>> = {
  backup: "Backup",
  restore_test: "Restore test",
};

export const BACKUP_STATUSES = ["succeeded", "failed"] as const;
export type BackupStatus = (typeof BACKUP_STATUSES)[number];

const DESTINATION_MAX = 300;
const NOTE_MAX = 1000;

/** What the backup script (or the person running a restore drill) reports (`pnpm backup:record`). */
export const backupRunInputSchema = z
  .strictObject({
    kind: z.enum(BACKUP_KINDS).default("backup"),
    status: z.enum(BACKUP_STATUSES),
    startedAt: instantSchema,
    finishedAt: instantSchema,
    sizeBytes: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    /** Where the copy went, as a label (bucket and path); never a credential. */
    destination: z.string().trim().min(1).max(DESTINATION_MAX).optional(),
    /** SHA-256 of the dump, hex. */
    checksum: z
      .string()
      .trim()
      .toLowerCase()
      // 64 hex digits: matches "9f86d081…0a08" (64 chars), rejects "9f86d0" and "xyz…".
      // https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B64%7D%24
      .regex(/^[0-9a-f]{64}$/, { error: "Use the 64-character SHA-256 hex digest" })
      .optional(),
    note: z.string().trim().min(1).max(NOTE_MAX).optional(),
  })
  .refine((run) => run.startedAt <= run.finishedAt, {
    error: "Finishes before it starts",
    path: ["finishedAt"],
  })
  .refine((run) => run.status === "succeeded" || run.note !== undefined, {
    error: "Say why it failed",
    path: ["note"],
  });
export type BackupRunInput = z.output<typeof backupRunInputSchema>;

export interface BackupRunDto {
  readonly id: string;
  readonly kind: BackupKind;
  readonly status: BackupStatus;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly sizeBytes: number | null;
  readonly destination: string | null;
  readonly checksum: string | null;
  readonly note: string | null;
}

export const HEALTH_LEVELS = ["ok", "warning", "critical"] as const;
export type HealthLevel = (typeof HEALTH_LEVELS)[number];

export const HEALTH_AREAS = ["api", "database", "worker", "backup", "terminals"] as const;
export type HealthArea = (typeof HEALTH_AREAS)[number];

export interface HealthProblemDto {
  readonly area: HealthArea;
  readonly level: Exclude<HealthLevel, "ok">;
  /** Stable code, e.g. `backup_stale`, for links and de-duplicated alerts. */
  readonly code: string;
  readonly message: string;
}

export const TERMINAL_HEALTH_STATES = ["online", "offline", "never"] as const;
export type TerminalHealthState = (typeof TERMINAL_HEALTH_STATES)[number];

export interface TerminalHealthDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly type: TerminalType;
  readonly branch: BranchRefDto;
  readonly appVersion: string | null;
  readonly lastSeenAt: string | null;
  readonly lastSyncAt: string | null;
  readonly state: TerminalHealthState;
  /** A desktop till that has not synced within the threshold. */
  readonly syncStale: boolean;
}

/** OPS-09 (D-235): what kind of record a retention policy covers. */
export const DATA_CLASSES = [
  "financial",
  "audit",
  "compliance",
  "security",
  "operational",
  "message_content",
  "transient",
] as const;
export type DataClass = (typeof DATA_CLASSES)[number];

export const DATA_CLASS_LABELS: Readonly<Record<DataClass, string>> = {
  financial: "Financial and VAT records",
  audit: "Audit log",
  compliance: "Compliance evidence",
  security: "Security records",
  operational: "Operational logs",
  message_content: "Message content",
  transient: "Abandoned carts",
};

export const RETENTION_ACTIONS = ["keep", "delete", "redact"] as const;
export type RetentionAction = (typeof RETENTION_ACTIONS)[number];

/** One retention policy (`GET /system/retention`). */
export interface RetentionPolicyDto {
  readonly key: string;
  readonly dataClass: DataClass;
  readonly label: string;
  readonly description: string;
  readonly tables: readonly string[];
  /** `keep`: never removed by the system; `delete`: rows go; `redact`: personal fields blanked. */
  readonly action: RetentionAction;
  readonly keep: { readonly amount: number; readonly unit: "days" | "months" | "years" };
  /** The field of `security.dataRetention` that sets it; null when fixed (by law). */
  readonly settingField: string | null;
}

/** OPS-06 (D-235): monthly partitions of the large tables moved to the archive tablespace. */
export interface PartitionArchiveDto {
  /** The archive tablespace (`ARCHIVE_TABLESPACE`); null when none is set up. */
  readonly tablespace: string | null;
  /** Months a partition stays on the main tablespace after its month ends (the setting). */
  readonly afterMonths: number;
  /** Partitions already on the archive tablespace. */
  readonly archived: number;
  /** Partitions old enough that the next run moves them (0 when no tablespace is set up). */
  readonly waiting: number;
}

export interface RetentionOverviewDto {
  readonly policies: readonly RetentionPolicyDto[];
  readonly archive: PartitionArchiveDto;
  /** The latest `data-retention` run: when, and rows removed or blanked per policy. */
  readonly lastRun: {
    readonly at: string;
    readonly status: "running" | "succeeded" | "failed";
    readonly counts: Readonly<Record<string, number>>;
  } | null;
}

export interface SystemHealthDto {
  readonly checkedAt: string;
  readonly level: HealthLevel;
  readonly problems: readonly HealthProblemDto[];
  readonly api: {
    readonly version: string;
    readonly environment: string;
    readonly startedAt: string;
    readonly uptimeSeconds: number;
  };
  readonly database: {
    readonly latencyMs: number;
    readonly sizeBytes: number;
    /** Null when the API's database role may not read the migration journal. */
    readonly migrationsApplied: number | null;
    readonly lastMigrationAt: string | null;
    /** OPS-06 (D-235): the read replica reports use, when one is set up. */
    readonly replica: {
      readonly configured: boolean;
      /** Seconds behind the main database; null when not set up or not answering. */
      readonly lagSeconds: number | null;
      /** False when the replica lags past its limit or does not answer: reports use the main database. */
      readonly usedForReports: boolean;
    };
  };
  readonly worker: {
    readonly lastRunAt: string | null;
    readonly runningNow: number;
    readonly failedLast24h: number;
    /** Jobs whose latest run failed. */
    readonly failingJobs: readonly { readonly job: string; readonly failedAt: string }[];
  };
  readonly backup: {
    readonly lastSucceededAt: string | null;
    readonly lastRestoreTestAt: string | null;
    readonly recent: readonly BackupRunDto[];
  };
  readonly terminals: {
    readonly total: number;
    readonly online: number;
    readonly offline: number;
    readonly syncStale: number;
    readonly rows: readonly TerminalHealthDto[];
  };
}
