/**
 * System roles. Summaries come from docs/01-requirements.md §3; the default permissions of each
 * role are in `permissions.ts` (`DEFAULT_ROLE_PERMISSIONS`).
 *
 * Roles of later phases were added by the tasks that build those modules: warehouse, purchaser,
 * hr, auditor (6.1); marketing, support, sales_rep, b2b_buyer (7.1). The AUTH-10 roles
 * (supervisor … system admin) are seeded from phase 1.
 */

/** Who a role or permission is for. Staff permissions can never be granted to external users. */
export type Audience = "staff" | "supplier" | "customer" | "investor";

export interface SystemRoleDefinition {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly audience: Audience;
  /** A locked role cannot be edited, archived, or reset: the owner always has every permission. */
  readonly locked: boolean;
}

export const SYSTEM_ROLE_DEFINITIONS = [
  {
    key: "owner",
    name: "Owner",
    description:
      "Everything, all branches. The only role that manages roles, sees profit and changes settings.",
    audience: "staff",
    locked: true,
  },
  {
    key: "manager",
    name: "Manager",
    description:
      "Runs one or more branches: approvals, purchasing, stock, staff shifts and branch reports. No system settings.",
    audience: "staff",
    locked: false,
  },
  {
    key: "cashier",
    name: "Cashier",
    description:
      "POS only: sell, take payment, hold and recall bills, open and close own shift. Returns, voids and overrides need a manager PIN.",
    audience: "staff",
    locked: false,
  },
  {
    key: "inventory",
    name: "Inventory",
    description:
      "Products (no cost or price approval), purchase receiving, transfers, stock counts and labels.",
    audience: "staff",
    locked: false,
  },
  {
    key: "accountant",
    name: "Accountant",
    description:
      "Supplier payments, customer collections, expenses, accounting and VAT reports. Read-only on sales and stock.",
    audience: "staff",
    locked: false,
  },
  {
    key: "delivery",
    name: "Delivery",
    description:
      "Sees assigned online orders, updates delivery status and records cash-on-delivery collection.",
    audience: "staff",
    locked: false,
  },
  // AUTH-10: additional seeded roles.
  {
    key: "supervisor",
    name: "Supervisor",
    description:
      "Floor and counter lead: approves voids, returns, discounts and no-sale opens at the POS, runs shifts and counts. No purchasing or settings.",
    audience: "staff",
    locked: false,
  },
  {
    key: "area_manager",
    name: "Area manager",
    description:
      "Oversees the branches of a region: approvals, purchasing, stock and reports across the branches assigned. No system settings.",
    audience: "staff",
    locked: false,
  },
  {
    key: "category_manager",
    name: "Category manager",
    description:
      "Owns categories and products: catalog, selling prices, promotions and supplier product lists. No cost or profit by default.",
    audience: "staff",
    locked: false,
  },
  {
    key: "picker",
    name: "Picker",
    description: "Picks and packs online orders on a handheld.",
    audience: "staff",
    locked: false,
  },
  {
    key: "call_centre_agent",
    name: "Call-centre agent",
    description: "Takes phone orders for customers and looks up customers, products and offers.",
    audience: "staff",
    locked: false,
  },
  {
    key: "vat_officer",
    name: "VAT officer",
    description:
      "VAT registers, return figures, credit and debit notes; read-only on sales and purchases.",
    audience: "staff",
    locked: false,
  },
  {
    key: "compliance_officer",
    name: "Compliance officer",
    description:
      "Read-only oversight of the audit log, settings, users, stock and VAT records; verifies the audit chain.",
    audience: "staff",
    locked: false,
  },
  {
    key: "system_admin",
    name: "System administrator",
    description:
      "Users, sessions, terminals, background jobs and system health. Cannot edit roles or settings, and sees no money.",
    audience: "staff",
    locked: false,
  },
  // Phase 6 (task 6.1).
  {
    key: "warehouse",
    name: "Warehouse",
    description:
      "Distribution centre work: bins, put-away, quality checks, picking, packing, dispatch, receiving and bin counts.",
    audience: "staff",
    locked: false,
  },
  {
    key: "purchaser",
    name: "Purchaser",
    description:
      "Requisitions, quotations, purchase orders, supplier price lists, trade terms, claims and consignment.",
    audience: "staff",
    locked: false,
  },
  {
    key: "hr",
    name: "HR",
    description:
      "Employees, rosters, attendance, leave and payroll preparation. Payroll approval stays with the owner.",
    audience: "staff",
    locked: false,
  },
  {
    key: "auditor",
    name: "Auditor",
    description:
      "Read-only access to the books, VAT, stock and the audit log, and the auditor export. Changes nothing.",
    audience: "staff",
    locked: false,
  },
  // Phase 7 (task 7.1).
  {
    key: "marketing",
    name: "Marketing",
    description:
      "Segments, campaigns, automations, loyalty tiers, referrals, gift cards and storefront content. No cost data.",
    audience: "staff",
    locked: false,
  },
  {
    key: "support",
    name: "Customer support",
    description:
      "Customer service tickets, order issues and refunds within the support limit; sees the customer 360 view.",
    audience: "staff",
    locked: false,
  },
  {
    key: "sales_rep",
    name: "Sales rep",
    description:
      "B2B field sales: own business customers and beats, quotations, sales orders and collections.",
    audience: "staff",
    locked: false,
  },
  {
    key: "supplier",
    name: "Supplier",
    description:
      "External. The supplier's main portal user: orders, receipts, returns, payments, balance, and its own sub-users (AUTH-12).",
    audience: "supplier",
    locked: false,
  },
  {
    key: "supplier_sales",
    name: "Supplier sales rep",
    description:
      "External. A supplier's sales rep: answers orders, sends ASNs and documents; no payments.",
    audience: "supplier",
    locked: false,
  },
  {
    key: "supplier_accounts",
    name: "Supplier accountant",
    description:
      "External. A supplier's accountant: payments, ledger and statements; no order answers.",
    audience: "supplier",
    locked: false,
  },
  {
    key: "investor",
    name: "Investor",
    description:
      "External. A store investor: own stores' gross margin, settlements and account, read only (FRN-05).",
    audience: "investor",
    locked: false,
  },
  {
    key: "customer",
    name: "Customer",
    description: "External. Own profile, addresses, orders, points and credit balance.",
    audience: "customer",
    locked: false,
  },
  {
    key: "b2b_buyer",
    name: "B2B buyer",
    description:
      "External. A business customer's buyer: the company's price list, quotes, orders, invoices and statement.",
    audience: "customer",
    locked: false,
  },
] as const satisfies readonly SystemRoleDefinition[];

export type Role = (typeof SYSTEM_ROLE_DEFINITIONS)[number]["key"];

/** Keys of the seeded system roles. */
export const ROLES: readonly Role[] = SYSTEM_ROLE_DEFINITIONS.map((role) => role.key);

/** Roles that belong to shop staff (as opposed to external parties). */
export const STAFF_ROLES = [
  "owner",
  "manager",
  "cashier",
  "inventory",
  "accountant",
  "delivery",
  "supervisor",
  "area_manager",
  "category_manager",
  "picker",
  "call_centre_agent",
  "vat_officer",
  "compliance_officer",
  "system_admin",
  "warehouse",
  "purchaser",
  "hr",
  "auditor",
  "marketing",
  "support",
  "sales_rep",
] as const satisfies readonly Role[];

export const OWNER_ROLE = "owner" satisfies Role;

export function isSystemRole(key: string): key is Role {
  return (ROLES as readonly string[]).includes(key);
}

export function systemRoleDefinition(key: Role): SystemRoleDefinition {
  const definition = SYSTEM_ROLE_DEFINITIONS.find((role) => role.key === key);
  if (!definition) throw new RangeError(`unknown system role: ${key}`);
  return definition;
}

/** The largest manual discount a role gives without a manager PIN (PRC-06), share in basis points. */
export interface RoleDiscountLimits {
  readonly lineBp: number;
  readonly billBp: number;
}

/**
 * D-159 (Q-PR4, Q-P3a): the limits a system role starts with; editable per role afterwards.
 * Roles not listed start at 0 (every manual discount needs a PIN). The owner is unlimited.
 */
export const DEFAULT_ROLE_DISCOUNT_LIMITS: Readonly<Partial<Record<Role, RoleDiscountLimits>>> = {
  cashier: { lineBp: 500, billBp: 200 },
  supervisor: { lineBp: 1000, billBp: 500 },
  manager: { lineBp: 2000, billBp: 1000 },
  area_manager: { lineBp: 2000, billBp: 1000 },
  owner: { lineBp: 10_000, billBp: 10_000 },
};
