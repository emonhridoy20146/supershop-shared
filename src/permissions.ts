/**
 * Permission catalogue. Every permission string used anywhere in the system is declared here,
 * grouped by module, with the label shown in the role editor (docs/01-requirements.md §3,
 * docs/06-security.md §3).
 *
 * - Format: `<resource>.<action>` or `<resource>.<sub>.<action>`, lower case, `_` inside words.
 * - Add permissions; never rename or remove one (stored in `role_permissions`).
 * - `requires` lists permissions that make no sense without this one (e.g. editing needs
 *   viewing). Role sets are always closed under `requires` (see `withRequiredPermissions`).
 * - `sensitive` marks permissions that expose money, credentials or controls; the role editor
 *   highlights them.
 * - Modules of phases 6–7 add their groups in tasks 6.1 and 7.1.
 */
import { OWNER_ROLE, type Audience, type Role } from "./roles";

export interface PermissionDefinition {
  readonly key: string;
  readonly label: string;
  readonly sensitive?: boolean;
  readonly requires?: readonly string[];
}

export interface PermissionGroupDefinition {
  readonly key: string;
  readonly label: string;
  readonly audience: Audience;
  readonly permissions: readonly PermissionDefinition[];
}

export const PERMISSION_GROUPS = [
  {
    key: "org",
    label: "Organisation",
    audience: "staff",
    permissions: [
      { key: "business.view", label: "View the business profile" },
      {
        key: "business.update",
        label: "Edit the business profile and tax settings",
        sensitive: true,
        requires: ["business.view"],
      },
      { key: "branch.view", label: "View branches and regions" },
      {
        key: "branch.manage",
        label: "Create and edit branches and regions; activate and deactivate branches",
        sensitive: true,
        requires: ["branch.view"],
      },
      { key: "terminal.view", label: "View terminals (counters)" },
      {
        key: "terminal.manage",
        label: "Create, edit and deactivate terminals; issue registration codes",
        sensitive: true,
        requires: ["terminal.view"],
      },
      { key: "settings.view", label: "View settings" },
      {
        key: "settings.update",
        label: "Change settings",
        sensitive: true,
        requires: ["settings.view"],
      },
      {
        key: "number_series.manage",
        label: "Edit number series prefixes and starting numbers",
        sensitive: true,
        requires: ["settings.view"],
      },
      {
        key: "sync.review",
        label: "Review flags raised by offline sync",
        requires: ["terminal.view"],
      },
    ],
  },
  {
    key: "access",
    label: "Users and roles",
    audience: "staff",
    permissions: [
      { key: "user.view", label: "View users" },
      { key: "user.create", label: "Create users", requires: ["user.view"] },
      {
        key: "user.update",
        label: "Edit users, their roles and branches",
        requires: ["user.view"],
      },
      {
        key: "user.deactivate",
        label: "Deactivate and reactivate users",
        sensitive: true,
        requires: ["user.view"],
      },
      {
        key: "user.password.reset",
        label: "Reset other users' passwords",
        sensitive: true,
        requires: ["user.view"],
      },
      {
        key: "user.pin.reset",
        label: "Set and reset other users' PINs",
        sensitive: true,
        requires: ["user.view"],
      },
      {
        key: "user.sessions.manage",
        label: "View and end other users' sessions",
        sensitive: true,
        requires: ["user.view"],
      },
      { key: "role.view", label: "View roles and their permissions" },
      {
        key: "role.manage",
        label: "Create and edit roles and their permissions",
        sensitive: true,
        requires: ["role.view"],
      },
    ],
  },
  {
    key: "admin",
    label: "Audit and administration",
    audience: "staff",
    permissions: [
      { key: "audit.view", label: "View the audit log", sensitive: true },
      {
        key: "audit.verify",
        label: "Verify the audit log hash chain",
        requires: ["audit.view"],
      },
      { key: "data.export", label: "Export all master data", sensitive: true },
      { key: "system.health.view", label: "View system health and terminal sync status" },
      { key: "job.view", label: "View background jobs and their run log" },
      { key: "job.manage", label: "Retry and cancel background jobs", requires: ["job.view"] },
    ],
  },
  {
    key: "catalog",
    label: "Catalog",
    audience: "staff",
    permissions: [
      { key: "product.view", label: "View products and selling prices" },
      {
        key: "product.create",
        label: "Create products and variants",
        requires: ["product.view"],
      },
      {
        key: "product.update",
        label: "Edit products, variants, barcodes and packs",
        requires: ["product.view"],
      },
      {
        key: "product.price.update",
        label: "Change selling prices and schedule price changes",
        sensitive: true,
        requires: ["product.view"],
      },
      {
        key: "product.import",
        label: "Import products from CSV or XLSX",
        requires: ["product.create", "product.update"],
      },
      { key: "product.export", label: "Export products", requires: ["product.view"] },
      { key: "category.manage", label: "Manage categories", requires: ["product.view"] },
      { key: "brand.manage", label: "Manage brands", requires: ["product.view"] },
      { key: "unit.manage", label: "Manage units of measure", requires: ["product.view"] },
      { key: "label.print", label: "Print barcode and shelf labels", requires: ["product.view"] },
      { key: "cost.view", label: "See purchase cost, average cost and margin", sensitive: true },
    ],
  },
  {
    key: "pricing",
    label: "Promotions",
    audience: "staff",
    permissions: [
      { key: "promotion.view", label: "View promotions and coupons" },
      {
        key: "promotion.manage",
        label: "Create, edit and end promotions and price tiers",
        sensitive: true,
        requires: ["promotion.view"],
      },
      { key: "coupon.manage", label: "Create and edit coupons", requires: ["promotion.view"] },
    ],
  },
  {
    key: "purchasing",
    label: "Suppliers and purchasing",
    audience: "staff",
    permissions: [
      { key: "supplier.view", label: "View suppliers" },
      {
        key: "supplier.manage",
        label: "Create and edit suppliers and their product lists",
        requires: ["supplier.view"],
      },
      {
        key: "supplier.portal.manage",
        label: "Manage supplier portal users and what they can see",
        sensitive: true,
        requires: ["supplier.view"],
      },
      { key: "po.view", label: "View purchase orders" },
      {
        key: "po.create",
        label: "Create and edit draft purchase orders",
        requires: ["po.view", "supplier.view"],
      },
      {
        key: "po.approve",
        label: "Approve purchase orders",
        sensitive: true,
        requires: ["po.view"],
      },
      { key: "po.cancel", label: "Cancel purchase orders", requires: ["po.view"] },
      {
        key: "po.share",
        label: "Share purchase orders with suppliers by link",
        requires: ["po.view"],
      },
      { key: "grn.view", label: "View goods receipts" },
      {
        key: "grn.create",
        label: "Create and edit draft goods receipts",
        requires: ["grn.view", "supplier.view"],
      },
      {
        key: "grn.post",
        label: "Post goods receipts to stock and the supplier ledger",
        sensitive: true,
        requires: ["grn.view"],
      },
      { key: "purchase_return.view", label: "View purchase returns" },
      {
        key: "purchase_return.create",
        label: "Create draft purchase returns",
        requires: ["purchase_return.view"],
      },
      {
        key: "purchase_return.post",
        label: "Post purchase returns",
        sensitive: true,
        requires: ["purchase_return.view"],
      },
    ],
  },
  {
    key: "inventory",
    label: "Inventory",
    audience: "staff",
    permissions: [
      { key: "stock.view", label: "View stock levels and stock cards" },
      { key: "stock.adjust", label: "Create stock adjustments", requires: ["stock.view"] },
      {
        key: "stock.adjust.approve",
        label: "Approve stock adjustments above the approval threshold",
        sensitive: true,
        requires: ["stock.view"],
      },
      { key: "stock.count", label: "Count stock on count sheets", requires: ["stock.view"] },
      {
        key: "stock.count.post",
        label: "Review and post stock counts",
        sensitive: true,
        requires: ["stock.view"],
      },
      {
        key: "stock.import",
        label: "Import opening stock",
        sensitive: true,
        requires: ["stock.view"],
      },
      {
        key: "stock.move",
        label: "Move stock between locations of a branch",
        requires: ["stock.view"],
      },
      {
        key: "stock.verify",
        label: "Check that stock levels match the stock ledger",
        requires: ["stock.view"],
      },
      {
        key: "location.manage",
        label: "Create and edit stock locations of a branch",
        sensitive: true,
        requires: ["stock.view"],
      },
      { key: "transfer.view", label: "View branch transfers" },
      { key: "transfer.create", label: "Request branch transfers", requires: ["transfer.view"] },
      { key: "transfer.dispatch", label: "Dispatch branch transfers", requires: ["transfer.view"] },
      { key: "transfer.receive", label: "Receive branch transfers", requires: ["transfer.view"] },
      {
        key: "repack.create",
        label: "Repack bulk stock into retail packs",
        requires: ["stock.view"],
      },
      {
        key: "destruction.create",
        label: "Record destruction of expired or unsafe goods",
        sensitive: true,
        requires: ["stock.view"],
      },
    ],
  },
  {
    key: "pos",
    label: "Point of sale",
    audience: "staff",
    permissions: [
      { key: "pos.access", label: "Sell at the POS: scan, take payment, hold and recall bills" },
      {
        key: "pos.discount",
        label: "Give manual discounts within the role's limit",
        requires: ["pos.access"],
      },
      {
        key: "drawer.no_sale",
        label: "Open the cash drawer without a sale",
        sensitive: true,
        requires: ["pos.access"],
      },
      {
        key: "shift.operate",
        label: "Open and close own shift; cash in, cash out and drops",
        requires: ["pos.access"],
      },
      { key: "shift.view", label: "View all shifts and X/Z reports" },
      {
        key: "shift.manage",
        label: "Review cash variances and close other cashiers' shifts",
        sensitive: true,
        requires: ["shift.view"],
      },
      { key: "sale.view", label: "View sales and invoices" },
      { key: "sale.reprint", label: "Reprint receipts" },
      { key: "sale.void", label: "Void sales", sensitive: true, requires: ["sale.view"] },
      {
        key: "sale.review",
        label: "Review flagged sales (offline uploads, price differences, negative stock)",
        requires: ["sale.view"],
      },
      {
        key: "sale.activity.view",
        label: "See bills cancelled before payment and lines removed at the counter",
        requires: ["sale.view"],
      },
      {
        key: "sale.return",
        label: "Process returns and exchanges",
        sensitive: true,
        requires: ["sale.view"],
      },
      {
        key: "override.discount",
        label: "Approve discounts above the cashier limit",
        sensitive: true,
      },
      { key: "override.price", label: "Approve price changes at the POS", sensitive: true },
      { key: "override.void", label: "Approve voids after payment", sensitive: true },
      {
        key: "override.return",
        label: "Approve returns outside the return window",
        sensitive: true,
      },
      {
        key: "override.credit_limit",
        label: "Approve over-limit or overdue credit sales",
        sensitive: true,
      },
      {
        key: "override.no_sale",
        label: "Approve opening the drawer without a sale",
        sensitive: true,
      },
    ],
  },
  {
    key: "customers",
    label: "Customers and loyalty",
    audience: "staff",
    permissions: [
      {
        key: "customer.view",
        label: "Find customers by phone, code or card (name and phone masked, points only)",
      },
      {
        key: "customer.view_details",
        label: "See customers' full details and purchase history, and search the customer list",
        sensitive: true,
        requires: ["customer.view"],
      },
      { key: "customer.create", label: "Create customers", requires: ["customer.view"] },
      { key: "customer.update", label: "Edit customers", requires: ["customer.view"] },
      {
        key: "customer.merge",
        label: "Merge duplicate customers",
        sensitive: true,
        requires: ["customer.update"],
      },
      {
        key: "customer.export",
        label: "Export customer data",
        sensitive: true,
        requires: ["customer.view"],
      },
      {
        key: "customer_group.manage",
        label: "Manage customer groups",
        requires: ["customer.view"],
      },
      {
        key: "points.adjust",
        label: "Adjust loyalty points by hand",
        sensitive: true,
        requires: ["customer.view"],
      },
    ],
  },
  {
    key: "credit",
    label: "Credit (baki)",
    audience: "staff",
    permissions: [
      {
        key: "credit.view",
        label: "View credit accounts, ledgers and statements",
        requires: ["customer.view"],
      },
      {
        key: "credit.account.manage",
        label: "Open credit accounts and change their status and terms",
        sensitive: true,
        requires: ["credit.view"],
      },
      {
        key: "credit.limit.update",
        label: "Change credit limits",
        sensitive: true,
        requires: ["credit.view"],
      },
      { key: "credit.collect", label: "Receive customer payments and allocate them to invoices" },
      {
        key: "credit.write_off",
        label: "Write off bad debt",
        sensitive: true,
        requires: ["credit.view"],
      },
    ],
  },
  {
    key: "payments",
    label: "Payments and cash",
    audience: "staff",
    permissions: [
      {
        key: "supplier_payment.view",
        label: "View supplier payments and ledgers",
        requires: ["supplier.view"],
      },
      {
        key: "supplier_payment.create",
        label: "Pay suppliers and allocate payments to bills",
        sensitive: true,
        requires: ["supplier_payment.view"],
      },
      {
        key: "supplier_payment.void",
        label: "Void supplier payments",
        sensitive: true,
        requires: ["supplier_payment.view"],
      },
      { key: "cash_account.view", label: "View tills, safes, bank and MFS accounts" },
      {
        key: "cash_account.manage",
        label: "Create and edit cash accounts",
        sensitive: true,
        requires: ["cash_account.view"],
      },
      {
        key: "cash_transfer.create",
        label: "Transfer between cash accounts and record bank deposits",
        sensitive: true,
        requires: ["cash_account.view"],
      },
      {
        key: "mfs.verify",
        label: "Mark MFS transactions as verified",
        requires: ["cash_account.view"],
      },
      { key: "cheque.manage", label: "Record and update cheques", requires: ["cash_account.view"] },
    ],
  },
  {
    key: "accounting",
    label: "Accounting",
    audience: "staff",
    permissions: [
      { key: "account.view", label: "View the chart of accounts, journals and ledgers" },
      {
        key: "account.manage",
        label: "Edit the chart of accounts",
        sensitive: true,
        requires: ["account.view"],
      },
      {
        key: "journal.create",
        label: "Post manual journal entries",
        sensitive: true,
        requires: ["account.view"],
      },
      { key: "expense.view", label: "View expenses" },
      { key: "expense.create", label: "Record expenses", requires: ["expense.view"] },
      {
        key: "expense.manage",
        label: "Manage expense categories and recurring expenses",
        requires: ["expense.view"],
      },
      {
        key: "drawing.create",
        label: "Record owner drawings and capital injections",
        sensitive: true,
        requires: ["account.view"],
      },
      {
        key: "period_lock.update",
        label: "Set the fiscal year and the period lock date",
        sensitive: true,
        requires: ["account.view"],
      },
    ],
  },
  {
    key: "vat",
    label: "VAT and compliance",
    audience: "staff",
    permissions: [
      { key: "vat.view", label: "View VAT registers and the monthly VAT summary" },
      {
        key: "vat.export",
        label: "Export VAT registers and return files",
        sensitive: true,
        requires: ["vat.view"],
      },
      {
        key: "vat.note.create",
        label: "Issue VAT credit and debit notes",
        sensitive: true,
        requires: ["vat.view"],
      },
      {
        key: "vat.adjust",
        label: "Claim input VAT late and post VAT adjustments",
        sensitive: true,
        requires: ["vat.view"],
      },
    ],
  },
  {
    key: "reports",
    label: "Reports",
    audience: "staff",
    permissions: [
      { key: "dashboard.view", label: "View the dashboard" },
      { key: "notification.view", label: "See notifications and the approval inbox" },
      { key: "report.sales", label: "Sales reports" },
      { key: "report.stock", label: "Stock reports" },
      { key: "report.purchase", label: "Purchase reports" },
      { key: "report.cashier", label: "Cashier and shift reports" },
      {
        key: "report.accounting",
        label: "Accounting reports: trial balance, profit and loss, balance sheet",
        sensitive: true,
      },
      {
        key: "report.profit",
        label: "Gross profit and margin reports",
        sensitive: true,
        requires: ["cost.view"],
      },
      { key: "report.export", label: "Export and print reports" },
    ],
  },
  {
    key: "online",
    label: "Online orders",
    audience: "staff",
    permissions: [
      { key: "order.view", label: "View online orders" },
      {
        key: "order.create",
        label: "Enter phone orders for customers",
        requires: ["order.view"],
      },
      {
        key: "order.manage",
        label: "Confirm, edit and cancel online orders",
        requires: ["order.view"],
      },
      { key: "order.pick", label: "Pick and pack online orders", requires: ["order.view"] },
      {
        key: "order.assign",
        label: "Assign orders to delivery staff",
        requires: ["order.view"],
      },
      {
        key: "order.deliver",
        label: "Deliver assigned orders and record cash on delivery",
        requires: ["order.view"],
      },
      { key: "storefront.manage", label: "Manage storefront banners and featured products" },
      { key: "delivery_zone.manage", label: "Manage delivery zones and slots" },
    ],
  },
  {
    key: "messaging",
    label: "SMS and notifications",
    audience: "staff",
    permissions: [
      { key: "sms.view", label: "View the SMS log and budget" },
      {
        key: "sms.send",
        label: "Send manual and bulk SMS to customers who consented",
        sensitive: true,
        requires: ["sms.view"],
      },
      { key: "sms.template.manage", label: "Edit SMS templates", requires: ["sms.view"] },
    ],
  },
  {
    key: "supplier_portal",
    label: "Supplier portal",
    audience: "supplier",
    permissions: [
      {
        key: "supplier_portal.access",
        label: "Use the supplier portal: own orders, receipts, returns, payments and ledger",
      },
    ],
  },
  {
    key: "store",
    label: "Online store",
    audience: "customer",
    permissions: [
      { key: "store.order", label: "Place and track own online orders" },
      { key: "store.account", label: "Manage own profile, addresses, points and credit statement" },
    ],
  },
] as const satisfies readonly PermissionGroupDefinition[];

export type PermissionGroupKey = (typeof PERMISSION_GROUPS)[number]["key"];
export type Permission = (typeof PERMISSION_GROUPS)[number]["permissions"][number]["key"];

export interface PermissionInfo {
  readonly key: Permission;
  readonly label: string;
  readonly group: PermissionGroupKey;
  readonly audience: Audience;
  readonly sensitive: boolean;
  readonly requires: readonly Permission[];
}

const INFO = new Map<string, PermissionInfo>();
for (const group of PERMISSION_GROUPS) {
  for (const definition of group.permissions as readonly PermissionDefinition[]) {
    INFO.set(definition.key, {
      key: definition.key as Permission,
      label: definition.label,
      group: group.key,
      audience: group.audience,
      sensitive: definition.sensitive ?? false,
      requires: (definition.requires ?? []) as readonly Permission[],
    });
  }
}

/** Every permission, in catalogue order. */
export const PERMISSIONS: readonly Permission[] = [...INFO.keys()] as Permission[];

export function isPermission(value: string): value is Permission {
  return INFO.has(value);
}

export function permissionInfo(permission: Permission): PermissionInfo {
  const info = INFO.get(permission);
  if (!info) throw new RangeError(`unknown permission: ${permission}`);
  return info;
}

export function permissionsForAudience(audience: Audience): readonly Permission[] {
  return PERMISSIONS.filter((permission) => permissionInfo(permission).audience === audience);
}

export const STAFF_PERMISSIONS = permissionsForAudience("staff");

/**
 * Adds every permission required by the given ones (transitively). Role editors and the API
 * store roles in this closed form so no role can hold "edit" without "view".
 */
export function withRequiredPermissions(permissions: Iterable<Permission>): Set<Permission> {
  const result = new Set<Permission>();
  const pending = [...permissions];
  while (pending.length > 0) {
    const next = pending.pop();
    if (next === undefined || result.has(next)) continue;
    result.add(next);
    pending.push(...permissionInfo(next).requires);
  }
  return result;
}

const OWNER_PERMISSIONS: readonly Permission[] = STAFF_PERMISSIONS;

/** The branch manager's defaults; the area manager starts from the same set. */
const MANAGER_DEFAULTS: readonly Permission[] = [
  "notification.view",
  "business.view",
  "branch.view",
  "terminal.view",
  "settings.view",
  "sync.review",
  "user.view",
  "user.pin.reset",
  "role.view",
  "system.health.view",
  "product.view",
  "product.create",
  "product.update",
  "product.price.update",
  "product.import",
  "product.export",
  "category.manage",
  "brand.manage",
  "unit.manage",
  "label.print",
  "cost.view",
  "promotion.view",
  "promotion.manage",
  "coupon.manage",
  "supplier.view",
  "supplier.manage",
  "po.view",
  "po.create",
  "po.approve",
  "po.cancel",
  "po.share",
  "grn.view",
  "grn.create",
  "grn.post",
  "purchase_return.view",
  "purchase_return.create",
  "purchase_return.post",
  "stock.view",
  "stock.adjust",
  "stock.adjust.approve",
  "stock.count",
  "stock.count.post",
  "stock.import",
  "stock.move",
  "stock.verify",
  "location.manage",
  "transfer.view",
  "transfer.create",
  "transfer.dispatch",
  "transfer.receive",
  "repack.create",
  "destruction.create",
  "pos.access",
  "pos.discount",
  "drawer.no_sale",
  "shift.operate",
  "shift.view",
  "shift.manage",
  "sale.view",
  "sale.activity.view",
  "sale.review",
  "sale.reprint",
  "sale.void",
  "sale.return",
  "override.discount",
  "override.price",
  "override.void",
  "override.return",
  "override.credit_limit",
  "override.no_sale",
  "customer.view",
  "customer.view_details",
  "customer.create",
  "customer.update",
  "credit.view",
  "credit.account.manage",
  "credit.collect",
  "supplier_payment.view",
  "cash_account.view",
  "cash_transfer.create",
  "mfs.verify",
  "expense.view",
  "expense.create",
  "dashboard.view",
  "report.sales",
  "report.stock",
  "report.purchase",
  "report.cashier",
  "report.export",
  "order.view",
  "order.create",
  "order.manage",
  "order.pick",
  "order.assign",
  "sms.view",
];

/** Default permissions of each seeded system role (docs/01-requirements.md §3). */
export const DEFAULT_ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  owner: OWNER_PERMISSIONS,
  manager: MANAGER_DEFAULTS,
  cashier: [
    "notification.view",
    "pos.access",
    "pos.discount",
    "shift.operate",
    "sale.reprint",
    "product.view",
    "credit.collect",
    // Find the customer at the counter by phone and register new ones (CUS-01, POS-14).
    "customer.view",
    "customer.create",
  ],
  inventory: [
    "notification.view",
    "product.view",
    "product.create",
    "product.update",
    "product.import",
    "product.export",
    "category.manage",
    "brand.manage",
    "unit.manage",
    "label.print",
    "supplier.view",
    "po.view",
    "grn.view",
    "grn.create",
    "grn.post",
    "purchase_return.view",
    "purchase_return.create",
    "stock.view",
    "stock.adjust",
    "stock.count",
    "transfer.view",
    "transfer.create",
    "transfer.dispatch",
    "transfer.receive",
    "repack.create",
    "report.stock",
  ],
  accountant: [
    "notification.view",
    "business.view",
    "branch.view",
    "product.view",
    "cost.view",
    "supplier.view",
    "po.view",
    "grn.view",
    "purchase_return.view",
    "stock.view",
    "transfer.view",
    "sale.view",
    "sale.activity.view",
    "sale.review",
    "shift.view",
    "customer.view",
    "customer.view_details",
    "credit.view",
    "credit.collect",
    "supplier_payment.view",
    "supplier_payment.create",
    "cash_account.view",
    "cash_account.manage",
    "cash_transfer.create",
    "mfs.verify",
    "cheque.manage",
    "account.view",
    "account.manage",
    "journal.create",
    "expense.view",
    "expense.create",
    "expense.manage",
    "vat.view",
    "vat.export",
    "vat.note.create",
    "vat.adjust",
    "dashboard.view",
    "report.sales",
    "report.stock",
    "report.purchase",
    "report.cashier",
    "report.accounting",
    "report.export",
  ],
  delivery: ["order.view", "order.deliver"],
  supervisor: [
    "notification.view",
    "pos.access",
    "pos.discount",
    "drawer.no_sale",
    "shift.operate",
    "shift.view",
    "sale.view",
    "sale.activity.view",
    "sale.review",
    "sale.reprint",
    "sale.void",
    "sale.return",
    "override.discount",
    "override.void",
    "override.return",
    "override.no_sale",
    "product.view",
    "label.print",
    "stock.view",
    "stock.count",
    "customer.view",
    "customer.view_details",
    "customer.create",
    "credit.collect",
    "order.view",
  ],
  area_manager: MANAGER_DEFAULTS,
  category_manager: [
    "notification.view",
    "product.view",
    "product.create",
    "product.update",
    "product.price.update",
    "product.import",
    "product.export",
    "category.manage",
    "brand.manage",
    "unit.manage",
    "label.print",
    "promotion.view",
    "promotion.manage",
    "coupon.manage",
    "supplier.view",
    "supplier.manage",
    "po.view",
    "stock.view",
    "dashboard.view",
    "report.sales",
    "report.stock",
    "report.purchase",
    "report.export",
  ],
  picker: ["order.view", "order.pick", "product.view", "stock.view"],
  call_centre_agent: [
    "notification.view",
    "order.view",
    "order.create",
    "customer.view",
    "customer.view_details",
    "customer.create",
    "customer.update",
    "product.view",
    "promotion.view",
  ],
  vat_officer: [
    "notification.view",
    "business.view",
    "branch.view",
    "vat.view",
    "vat.export",
    "vat.note.create",
    "vat.adjust",
    "sale.view",
    "sale.activity.view",
    "sale.review",
    "grn.view",
    "purchase_return.view",
    "supplier.view",
    "product.view",
    "dashboard.view",
    "report.sales",
    "report.purchase",
    "report.export",
  ],
  compliance_officer: [
    "notification.view",
    "business.view",
    "branch.view",
    "terminal.view",
    "settings.view",
    "user.view",
    "role.view",
    "audit.view",
    "audit.verify",
    "system.health.view",
    "product.view",
    "stock.view",
    "vat.view",
    "sms.view",
    "report.stock",
  ],
  system_admin: [
    "notification.view",
    "business.view",
    "branch.view",
    "terminal.view",
    "terminal.manage",
    "settings.view",
    "sync.review",
    "user.view",
    "user.create",
    "user.update",
    "user.deactivate",
    "user.password.reset",
    "user.pin.reset",
    "user.sessions.manage",
    "role.view",
    "audit.view",
    "system.health.view",
    "job.view",
    "job.manage",
  ],
  supplier: ["supplier_portal.access"],
  customer: ["store.order", "store.account"],
};

/** A user's granted permissions, as delivered by the API (`/auth/me`) or loaded per request. */
export type PermissionGrants = ReadonlySet<string> | readonly string[];

function holds(granted: PermissionGrants, permission: Permission): boolean {
  return "has" in granted ? granted.has(permission) : granted.includes(permission);
}

/** True when every one of `required` is granted. With no grants at all, nothing is allowed. */
export function can(
  granted: PermissionGrants | null | undefined,
  ...required: readonly Permission[]
): boolean {
  if (!granted || required.length === 0) return false;
  return required.every((permission) => holds(granted, permission));
}

/** True when at least one of `required` is granted. */
export function canAny(
  granted: PermissionGrants | null | undefined,
  ...required: readonly Permission[]
): boolean {
  if (!granted) return false;
  return required.some((permission) => holds(granted, permission));
}

/**
 * Effective permissions of a user from their roles. The owner role always holds every staff
 * permission, including permissions added after the role was stored. Unknown strings (for
 * example from a newer API) are ignored rather than trusted.
 */
export function resolvePermissions(
  roles: readonly { readonly key: string; readonly permissions: Iterable<string> }[],
): Set<Permission> {
  const result = new Set<Permission>();
  for (const role of roles) {
    if (role.key === OWNER_ROLE) {
      for (const permission of OWNER_PERMISSIONS) result.add(permission);
      continue;
    }
    for (const permission of role.permissions) {
      if (isPermission(permission)) result.add(permission);
    }
  }
  return result;
}
