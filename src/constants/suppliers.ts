/**
 * Zod-free constants of `schemas/suppliers.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/suppliers.ts` re-exports them.
 */
import type { MfsProvider } from "../schemas/suppliers";

export const MFS_PROVIDERS = ["bkash", "nagad", "rocket", "upay"] as const;

export const MFS_PROVIDER_LABELS: Readonly<Record<MfsProvider, string>> = {
  bkash: "bKash",
  nagad: "Nagad",
  rocket: "Rocket",
  upay: "Upay",
};

export const SUPPLIER_ACCOUNT_TYPES = ["bank", "mfs"] as const;

/**
 * D-159 (Q-SRM2): who bears the loss of consignment goods (damage, theft, count losses,
 * destruction) — the store pays for it like a sale (default), the supplier does not bill it, or
 * the supplier bears `consignmentSupplierShareBp` of it.
 */
export const CONSIGNMENT_SHRINKAGE_BEARERS = ["store", "supplier", "shared"] as const;

export const SUPPLIER_LEDGER_TYPES = [
  "opening",
  "purchase",
  "return",
  "payment",
  "advance",
  "adjustment",
  /** SRM-04/05: a debit note (rebate, claim, allowance) reduces what is owed. */
  "debit_note",
  /** SRM-09: a consignment settlement — what was sold of the supplier's goods is now owed. */
  "consignment",
  /** FIN-13: a month's rent billed by a landlord. */
  "rent",
  /** FIN-20: advance tax a supplier collected on its invoice (owed to it with the goods). */
  "advance_tax",
] as const;
