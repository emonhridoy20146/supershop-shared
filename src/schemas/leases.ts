/**
 * Leases (FIN-13, D-150): shop and warehouse leases under IFRS 16 — a right-of-use asset and a
 * lease liability at the present value of the rent, the asset depreciated straight-line, the
 * liability unwinding interest, the rent billed to the landlord monthly. Tax is computed on the
 * cash rent, so a report shows book expense against rent per year. All arithmetic is integer.
 */
import { z } from "zod";

import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import { yearMonthSchema } from "./finance";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import { LEASE_RENT_TIMINGS, LEASE_STATUSES, type LEASE_CHANGE_KINDS } from "../constants/leases";
export {
  LEASE_CHANGE_KINDS,
  LEASE_RENT_TIMINGS,
  LEASE_STATUSES,
  leasePresentValue,
  leasePresentValueOf,
  leaseRents,
  leaseSchedule,
  leaseScheduleOf,
} from "../constants/leases";
export type LeaseRentTiming = (typeof LEASE_RENT_TIMINGS)[number];

/** D-159 (Q-FIN13): the rent rises by `percentBp` every `everyMonths` months, compounding. */
export const leaseEscalationSchema = z.strictObject({
  everyMonths: z.int().min(1).max(120),
  percentBp: z.int().min(1).max(10_000),
});
export type LeaseEscalation = z.infer<typeof leaseEscalationSchema>;

export interface LeaseScheduleRow {
  readonly monthNo: number;
  readonly openingPaisa: number;
  readonly interestPaisa: number;
  readonly rentPaisa: number;
  readonly principalPaisa: number;
  readonly closingPaisa: number;
  readonly depreciationPaisa: number;
}
export type LeaseStatus = (typeof LEASE_STATUSES)[number];

export const createLeaseBodySchema = z.strictObject({
  id: idSchema,
  code: textSchema(20),
  description: textSchema(200),
  branchId: idSchema,
  /** The landlord, kept as a supplier (BIN/TIN for withholding, bank account for rent). */
  landlordId: idSchema,
  /** The first day of the lease; the first rent falls due at the end of that month. */
  startOn: businessDateSchema,
  termMonths: z.int().min(2).max(360),
  monthlyRentPaisa: positivePaisaSchema,
  /** Incremental borrowing rate, basis points a year. */
  discountRateBp: z.int().min(0).max(5_000),
  /** D-159 (Q-FIN13): rent at the end of each month (default) or at its start. */
  rentTiming: z.enum(LEASE_RENT_TIMINGS).default("arrears"),
  /** D-159 (Q-FIN13): yearly (or other) rent increases written into the agreement. */
  escalation: leaseEscalationSchema.nullable().default(null),
  note: nullableTextSchema(500).default(null),
});
export type CreateLeaseBody = z.input<typeof createLeaseBodySchema>;

/**
 * D-159 (Q-FIN13): renewing (extending) a lease. The months not booked yet and the new ones are
 * re-measured at the revised rate from the first unbooked month; the change in the liability
 * adjusts the right-of-use asset.
 */
export const renewLeaseBodySchema = z.strictObject({
  id: idSchema,
  extraMonths: z.int().min(1).max(360),
  /** The rent of the first added month; default the last rent (escalated as agreed). */
  monthlyRentPaisa: positivePaisaSchema.optional(),
  escalation: leaseEscalationSchema.nullable().optional(),
  /** The revised incremental borrowing rate; default the lease's. */
  discountRateBp: z.int().min(0).max(5_000).optional(),
  reason: textSchema(300),
});

/**
 * D-159 (Q-FIN13): ending a lease early from `fromMonth` (the first month no longer used; every
 * earlier month must be booked). The asset and the liability are taken off; any payment to the
 * landlord for ending early is billed; the difference is a gain or loss.
 */
export const terminateLeaseBodySchema = z.strictObject({
  id: idSchema,
  fromMonth: yearMonthSchema,
  penaltyPaisa: z.int().min(0).max(100_000_000_000).default(0),
  reason: textSchema(300),
});
export type LeaseChangeKind = (typeof LEASE_CHANGE_KINDS)[number];

export interface LeaseChangeDto {
  readonly id: string;
  readonly kind: LeaseChangeKind;
  readonly effectiveMonth: string;
  readonly liabilityBeforePaisa: number;
  readonly liabilityAfterPaisa: number;
  /** Added to (or taken from) the right-of-use asset. */
  readonly rightOfUseAdjustmentPaisa: number;
  readonly penaltyPaisa: number;
  /** Termination: positive = gain, negative = loss. */
  readonly gainPaisa: number;
  readonly reason: string;
  readonly createdAt: string;
}

export const leaseRunBodySchema = z.strictObject({
  /** The month to book (depreciation, interest, rent billed). */
  month: yearMonthSchema,
});

export const leaseListQuerySchema = listQuerySchema({
  sort: ["code", "startOn"],
  defaultSort: "code",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(LEASE_STATUSES).optional(),
  },
});

export const leaseTaxQuerySchema = z.strictObject({
  /** The tax (fiscal) year by its start year: 2026 = July 2026 – June 2027. */
  fiscalYearStart: z.coerce.number().int().min(2000).max(2200),
});

export interface LeaseDto {
  readonly id: string;
  readonly code: string;
  readonly description: string;
  readonly branch: BranchRefDto;
  readonly landlord: { readonly id: string; readonly code: string; readonly name: string };
  readonly startOn: string;
  readonly endOn: string;
  readonly termMonths: number;
  readonly monthlyRentPaisa: number;
  readonly discountRateBp: number;
  readonly presentValuePaisa: number;
  /** D-159 (Q-FIN13). Always set by the API. */
  readonly rentTiming?: LeaseRentTiming;
  readonly escalation?: LeaseEscalation | null;
  /** Right-of-use cost: present value plus re-measurements. Always set by the API. */
  readonly rightOfUseCostPaisa?: number;
  readonly terminatedOn?: string | null;
  readonly changes?: readonly LeaseChangeDto[];
  /** Months booked so far. */
  readonly monthsBooked: number;
  readonly liabilityPaisa: number;
  readonly rightOfUseNetPaisa: number;
  readonly status: LeaseStatus;
  readonly note: string | null;
  /** With `GET /leases/:id` only. */
  readonly schedule?: readonly (LeaseScheduleRow & {
    readonly month: string;
    readonly booked: boolean;
  })[];
  readonly createdAt: string;
  readonly createdBy: UserRefDto | null;
}

/** The result of booking a month: leases with an earlier month still open are skipped. */
export interface LeaseRunResultDto {
  readonly booked: readonly string[];
  readonly skipped: readonly {
    readonly leaseId: string;
    readonly code: string;
    readonly firstUnbookedMonth: string;
  }[];
}

export interface LeaseTaxRowDto {
  readonly lease: { readonly id: string; readonly code: string; readonly description: string };
  /** Book expense: depreciation + interest of the year's booked months. */
  readonly depreciationPaisa: number;
  readonly interestPaisa: number;
  readonly bookExpensePaisa: number;
  /** Deductible for tax: the rent of the same months. */
  readonly rentPaisa: number;
  /** Rent − book expense: positive when tax deducts more than the books. */
  readonly differencePaisa: number;
}
