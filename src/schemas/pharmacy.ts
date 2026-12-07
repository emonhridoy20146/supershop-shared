/**
 * Pharmacy module (task 7.X1, D-159 launch question 3, D-161). Off by default (`pharmacy.enabled`
 * per branch): products flagged as drugs carry their generic name, strength, dosage form and DGDA
 * registration; they are sold only at a branch with the module on and a valid drug licence;
 * prescription-only and controlled drugs need a recorded prescription that names them, and every
 * such sale or return is written to the dispensing register.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  isOrderedDateRange,
  listQuerySchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import type { BranchRefDto, UserRefDto } from "./purchasing";

/** OTC = over the counter; `prescription` = Rx only; `controlled` = narcotic/psychotropic (Rx and register). */
export const DRUG_CLASSES = ["otc", "prescription", "controlled"] as const;
export type DrugClass = (typeof DRUG_CLASSES)[number];

export const DRUG_CLASS_LABELS: Readonly<Record<DrugClass, string>> = {
  otc: "Over the counter (OTC)",
  prescription: "Prescription only (Rx)",
  controlled: "Controlled drug (Rx, register)",
};

/** True when a sale of this drug needs a prescription that names it. */
export function needsPrescription(drugClass: DrugClass | null | undefined): boolean {
  return drugClass === "prescription" || drugClass === "controlled";
}

/** A product's drug details; a drug is always expiry-tracked. */
export const drugInfoSchema = z.strictObject({
  drugClass: z.enum(DRUG_CLASSES),
  /** International non-proprietary (generic) name, e.g. "Paracetamol". */
  genericName: textSchema(160),
  /** e.g. "500 mg", "120 mg/5 ml". */
  strength: nullableTextSchema(60).default(null),
  /** e.g. "Tablet", "Syrup", "Injection". */
  dosageForm: nullableTextSchema(60).default(null),
  /** Directorate General of Drug Administration registration (DAR) number. */
  dgdaRegNo: nullableTextSchema(40).default(null),
});
export type DrugInfo = z.output<typeof drugInfoSchema>;

export interface DrugInfoDto {
  readonly drugClass: DrugClass;
  readonly genericName: string;
  readonly strength: string | null;
  readonly dosageForm: string | null;
  readonly dgdaRegNo: string | null;
}

// Prescriptions --------------------------------------------------------------------------------

export const MAX_PRESCRIPTION_ITEMS = 30;

export const prescriptionItemSchema = z.strictObject({
  variantId: idSchema,
  /** The quantity prescribed, in the SKU's base unit. */
  qtyMilli: positiveMilliQtySchema,
});

export const createPrescriptionBodySchema = z
  .strictObject({
    id: idSchema,
    branchId: idSchema,
    customerId: idSchema.nullable().default(null),
    patientName: textSchema(120),
    patientAge: z.int().min(0).max(130).nullable().default(null),
    prescriberName: textSchema(120),
    /** BMDC registration number of the doctor (or dentist). */
    prescriberRegNo: textSchema(40),
    issuedOn: businessDateSchema,
    /** Photos or scans of the prescription (`document_attachment` files). */
    fileIds: z.array(idSchema).max(5).default([]),
    note: nullableTextSchema(500).default(null),
    items: z.array(prescriptionItemSchema).min(1).max(MAX_PRESCRIPTION_ITEMS),
  })
  .refine((body) => new Set(body.items.map((item) => item.variantId)).size === body.items.length, {
    error: "A medicine is listed twice",
    path: ["items"],
  });
export type CreatePrescriptionBody = z.input<typeof createPrescriptionBodySchema>;

export const cancelPrescriptionBodySchema = z.strictObject({ reason: textSchema(300) });

export const PRESCRIPTION_STATUSES = ["open", "dispensed", "expired", "cancelled"] as const;
export type PrescriptionStatus = (typeof PRESCRIPTION_STATUSES)[number];

export const prescriptionListQuerySchema = listQuerySchema({
  sort: ["recordedAt", "issuedOn"],
  defaultSort: "-recordedAt",
  filters: {
    branchId: idSchema.optional(),
    customerId: idSchema.optional(),
    status: z.enum(PRESCRIPTION_STATUSES).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface VariantBriefDto {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  /** The base unit quantities are in (`pcs`, `kg` …). */
  readonly unitCode: string;
}

export interface PrescriptionItemDto {
  readonly variant: VariantBriefDto;
  readonly drug: DrugInfoDto | null;
  readonly prescribedMilli: number;
  /** Net of returns. */
  readonly dispensedMilli: number;
  readonly remainingMilli: number;
}

export interface PrescriptionDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly patientName: string;
  readonly patientAge: number | null;
  readonly prescriberName: string;
  readonly prescriberRegNo: string;
  readonly issuedOn: string;
  /** Last day it may be dispensed (`pharmacy.prescriptionValidDays`). */
  readonly validUntil: string;
  readonly status: PrescriptionStatus;
  readonly items: readonly PrescriptionItemDto[];
  readonly fileIds: readonly string[];
  readonly note: string | null;
  readonly recordedBy: UserRefDto;
  readonly recordedAt: string;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
}

// Dispensing register ----------------------------------------------------------------------------

export const DISPENSE_KINDS = ["sale", "return"] as const;
export type DispenseKind = (typeof DISPENSE_KINDS)[number];

export const dispenseRegisterQuerySchema = listQuerySchema({
  sort: ["dispensedAt"],
  defaultSort: "-dispensedAt",
  filters: {
    branchId: idSchema.optional(),
    variantId: idSchema.optional(),
    prescriptionId: idSchema.optional(),
    drugClass: z.enum(DRUG_CLASSES).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface DispenseEntryDto {
  readonly id: string;
  readonly kind: DispenseKind;
  readonly branch: BranchRefDto;
  readonly variant: VariantBriefDto;
  readonly drugClass: DrugClass;
  /** Positive for a sale, negative for a return. */
  readonly qtyMilli: number;
  readonly prescription: {
    readonly id: string;
    readonly patientName: string;
    readonly prescriberName: string;
    readonly prescriberRegNo: string;
  } | null;
  /** The sale (or, for a return, the sale it returns). */
  readonly sale: { readonly id: string; readonly invoiceNo: string };
  readonly saleReturnId: string | null;
  readonly businessDate: string;
  readonly dispensedBy: UserRefDto;
  readonly dispensedAt: string;
}

// Branch status ----------------------------------------------------------------------------------

export const pharmacyStatusQuerySchema = z.strictObject({ branchId: idSchema });

export interface PharmacyStatusDto {
  readonly branch: BranchRefDto;
  readonly enabled: boolean;
  /** The branch's drug licence in force today, if any. */
  readonly licence: {
    readonly id: string;
    readonly number: string;
    readonly expiresOn: string | null;
  } | null;
  /** Medicines can be sold at the branch today. */
  readonly canSell: boolean;
  /** Why not, when `canSell` is false. */
  readonly reason: string | null;
}
