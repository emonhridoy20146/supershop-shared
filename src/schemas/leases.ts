/**
 * Leases (FIN-13, D-150): shop and warehouse leases under IFRS 16 — a right-of-use asset and a
 * lease liability at the present value of the rent, the asset depreciated straight-line, the
 * liability unwinding interest, the rent billed to the landlord monthly. Tax is computed on the
 * cash rent, so a report shows book expense against rent per year. All arithmetic is integer.
 */
import { z } from "zod";
import { divRoundHalfUp, paisa, type Paisa } from "../money";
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

/** Monthly discounting: rate in basis points a year ÷ 12 months. */
const MONTHLY_SCALE = 120_000n;

/**
 * The present value of `months` equal rents paid at the end of each month, discounted at
 * `rateBp` a year (incremental borrowing rate): Σ rent ÷ (1 + r/12)^k, exactly, rounded half-up.
 */
export function leasePresentValue(input: {
  readonly monthlyRentPaisa: number;
  readonly months: number;
  readonly rateBp: number;
}): Paisa {
  const { months } = input;
  if (input.rateBp === 0) return paisa(input.monthlyRentPaisa * months);
  const base = MONTHLY_SCALE;
  const grown = MONTHLY_SCALE + BigInt(input.rateBp);
  // Σ_{k=1..n} rent × base^k × grown^(n−k)  ÷  grown^n
  let numerator = 0n;
  let basePower = 1n;
  const grownPowers: bigint[] = [1n];
  for (let k = 1; k <= months; k += 1) grownPowers.push((grownPowers[k - 1] ?? 1n) * grown);
  for (let k = 1; k <= months; k += 1) {
    basePower *= base;
    numerator += BigInt(input.monthlyRentPaisa) * basePower * (grownPowers[months - k] ?? 1n);
  }
  return paisa(Number(divRoundHalfUp(numerator, grownPowers[months] ?? 1n)));
}

export interface LeaseScheduleRow {
  readonly monthNo: number;
  readonly openingPaisa: number;
  readonly interestPaisa: number;
  readonly rentPaisa: number;
  readonly principalPaisa: number;
  readonly closingPaisa: number;
  readonly depreciationPaisa: number;
}

/**
 * The month-by-month schedule: interest on the opening liability (half-up), rent reduces it, the
 * last month clears what is left; the right-of-use asset is depreciated evenly, the remainder in
 * the last month, so both reach exactly zero.
 */
export function leaseSchedule(input: {
  readonly monthlyRentPaisa: number;
  readonly months: number;
  readonly rateBp: number;
}): { presentValuePaisa: Paisa; rows: LeaseScheduleRow[] } {
  const pv = leasePresentValue(input);
  const rows: LeaseScheduleRow[] = [];
  let balance = Number(pv);
  const evenDepreciation = Math.floor(Number(pv) / input.months);
  let depreciated = 0;
  for (let month = 1; month <= input.months; month += 1) {
    const last = month === input.months;
    let interest = Number(divRoundHalfUp(BigInt(balance) * BigInt(input.rateBp), MONTHLY_SCALE));
    let principal = input.monthlyRentPaisa - interest;
    if (last) {
      principal = balance;
      interest = input.monthlyRentPaisa - principal;
    }
    const depreciation = last ? Number(pv) - depreciated : evenDepreciation;
    depreciated += depreciation;
    rows.push({
      monthNo: month,
      openingPaisa: balance,
      interestPaisa: interest,
      rentPaisa: input.monthlyRentPaisa,
      principalPaisa: principal,
      closingPaisa: balance - principal,
      depreciationPaisa: depreciation,
    });
    balance -= principal;
  }
  return { presentValuePaisa: pv, rows };
}

export const LEASE_STATUSES = ["active", "ended"] as const;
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
  note: nullableTextSchema(500).default(null),
});
export type CreateLeaseBody = z.input<typeof createLeaseBodySchema>;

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
