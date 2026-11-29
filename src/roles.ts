/** System roles. Permissions per role are defined in docs/01-requirements.md §3. */
export const ROLES = [
  "owner",
  "manager",
  "cashier",
  "inventory",
  "accountant",
  "delivery",
  "supplier",
  "customer",
] as const;

export type Role = (typeof ROLES)[number];

/** Roles that belong to shop staff (as opposed to external parties). */
export const STAFF_ROLES = [
  "owner",
  "manager",
  "cashier",
  "inventory",
  "accountant",
  "delivery",
] as const satisfies readonly Role[];
