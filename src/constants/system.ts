/**
 * Zod-free constants of `schemas/system.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/system.ts` re-exports them.
 */
import type { BackupKind, DataClass, MasterDataArea } from "../schemas/system";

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

export const MASTER_DATA_EXPORT_FORMATS = ["xlsx", "csv"] as const;

/**
 * How identity and bank numbers (NID, bank and wallet account numbers) are written: `masked`
 * keeps the last four characters; `full` writes them whole and is recorded in the audit row.
 */
export const MASTER_DATA_PERSONAL_MODES = ["masked", "full"] as const;

// ADM-05: system health and the backup log ---------------------------------------------------

export const BACKUP_KINDS = ["backup", "restore_test"] as const;

export const BACKUP_KIND_LABELS: Readonly<Record<BackupKind, string>> = {
  backup: "Backup",
  restore_test: "Restore test",
};

export const BACKUP_STATUSES = ["succeeded", "failed"] as const;

export const HEALTH_LEVELS = ["ok", "warning", "critical"] as const;

export const HEALTH_AREAS = ["api", "database", "worker", "backup", "terminals"] as const;

export const TERMINAL_HEALTH_STATES = ["online", "offline", "never"] as const;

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
