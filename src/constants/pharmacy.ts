/**
 * Zod-free constants of `schemas/pharmacy.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/pharmacy.ts` re-exports them.
 */
import type { DrugClass } from "../schemas/pharmacy";

/** OTC = over the counter; `prescription` = Rx only; `controlled` = narcotic/psychotropic (Rx and register). */
export const DRUG_CLASSES = ["otc", "prescription", "controlled"] as const;

export const DRUG_CLASS_LABELS: Readonly<Record<DrugClass, string>> = {
  otc: "Over the counter (OTC)",
  prescription: "Prescription only (Rx)",
  controlled: "Controlled drug (Rx, register)",
};

/** True when a sale of this drug needs a prescription that names it. */
export function needsPrescription(drugClass: DrugClass | null | undefined): boolean {
  return drugClass === "prescription" || drugClass === "controlled";
}

// Prescriptions --------------------------------------------------------------------------------

export const MAX_PRESCRIPTION_ITEMS = 30;

export const PRESCRIPTION_STATUSES = ["open", "dispensed", "expired", "cancelled"] as const;

// Dispensing register ----------------------------------------------------------------------------

export const DISPENSE_KINDS = ["sale", "return"] as const;
