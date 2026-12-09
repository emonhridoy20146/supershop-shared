/**
 * Zod-free constants of `schemas/leases.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/leases.ts` re-exports them.
 */
import { divRoundHalfUp, paisa, type Paisa } from "../money";
import type { LeaseEscalation, LeaseRentTiming, LeaseScheduleRow } from "../schemas/leases";

/** Monthly discounting: rate in basis points a year ÷ 12 months. */
const MONTHLY_SCALE = 120_000n;

/** D-159 (Q-FIN13): rent paid at the end of each month (arrears) or at its start (advance). */
export const LEASE_RENT_TIMINGS = ["arrears", "advance"] as const;

/**
 * The rent of each month: `monthlyRentPaisa`, raised by the escalation every `everyMonths`
 * months (each step rounded half up from the previous rent).
 */
export function leaseRents(input: {
  readonly monthlyRentPaisa: number;
  readonly months: number;
  readonly escalation?: LeaseEscalation | null;
}): number[] {
  const rents: number[] = [];
  let rent = BigInt(input.monthlyRentPaisa);
  for (let month = 0; month < input.months; month += 1) {
    if (input.escalation && month > 0 && month % input.escalation.everyMonths === 0) {
      rent = divRoundHalfUp(rent * (10_000n + BigInt(input.escalation.percentBp)), 10_000n);
    }
    rents.push(Number(rent));
  }
  return rents;
}

/**
 * The present value of a series of monthly rents discounted at `rateBp` a year (incremental
 * borrowing rate), exactly, rounded half up: rents in arrears are discounted k months, rents in
 * advance k − 1 months.
 */
export function leasePresentValueOf(input: {
  readonly rents: readonly number[];
  readonly rateBp: number;
  readonly timing?: LeaseRentTiming;
}): Paisa {
  const months = input.rents.length;
  if (months === 0) return paisa(0);
  if (input.rateBp === 0) return paisa(input.rents.reduce((sum, rent) => sum + rent, 0));
  const advance = input.timing === "advance";
  const base = MONTHLY_SCALE;
  const grown = MONTHLY_SCALE + BigInt(input.rateBp);
  // Σ rent_k × base^e × grown^(n−e) ÷ grown^n, e = k (arrears) or k − 1 (advance).
  const grownPowers: bigint[] = [1n];
  const basePowers: bigint[] = [1n];
  for (let k = 1; k <= months; k += 1) {
    grownPowers.push((grownPowers[k - 1] ?? 1n) * grown);
    basePowers.push((basePowers[k - 1] ?? 1n) * base);
  }
  let numerator = 0n;
  input.rents.forEach((rent, index) => {
    const e = advance ? index : index + 1;
    numerator += BigInt(rent) * (basePowers[e] ?? 1n) * (grownPowers[months - e] ?? 1n);
  });
  return paisa(Number(divRoundHalfUp(numerator, grownPowers[months] ?? 1n)));
}

/**
 * The present value of `months` equal rents paid at the end of each month, discounted at
 * `rateBp` a year (incremental borrowing rate): Σ rent ÷ (1 + r/12)^k, exactly, rounded half-up.
 */
export function leasePresentValue(input: {
  readonly monthlyRentPaisa: number;
  readonly months: number;
  readonly rateBp: number;
}): Paisa {
  return leasePresentValueOf({
    rents: Array.from({ length: input.months }, () => input.monthlyRentPaisa),
    rateBp: input.rateBp,
  });
}

/**
 * The month-by-month schedule of a liability `liabilityPaisa` repaid by `rents`: interest on what
 * is owed during the month (the opening liability in arrears; less the month's rent in advance),
 * half up; the last month clears what is left. The right-of-use amount `rightOfUsePaisa` is
 * depreciated evenly, the remainder in the last month, so both reach exactly zero.
 */
export function leaseScheduleOf(input: {
  readonly rents: readonly number[];
  readonly rateBp: number;
  readonly timing?: LeaseRentTiming;
  readonly liabilityPaisa: number;
  readonly rightOfUsePaisa: number;
  /** The month number of the first row (1 for a new lease; later after a remeasurement). */
  readonly firstMonthNo?: number;
}): LeaseScheduleRow[] {
  const months = input.rents.length;
  const firstNo = input.firstMonthNo ?? 1;
  const rows: LeaseScheduleRow[] = [];
  let balance = input.liabilityPaisa;
  const evenDepreciation = months > 0 ? Math.floor(input.rightOfUsePaisa / months) : 0;
  let depreciated = 0;
  input.rents.forEach((rent, index) => {
    const last = index === months - 1;
    const owedDuring = input.timing === "advance" ? balance - rent : balance;
    let interest = Number(
      divRoundHalfUp(BigInt(Math.max(owedDuring, 0)) * BigInt(input.rateBp), MONTHLY_SCALE),
    );
    let principal = rent - interest;
    const next = input.rents[index + 1];
    if (input.timing === "advance" && index === months - 2 && next !== undefined) {
      // In advance nothing is owed after the last rent: the rounding settles a month earlier,
      // so the month closes at exactly the last rent.
      interest = next - (balance - rent);
      principal = rent - interest;
    }
    if (last) {
      principal = balance;
      interest = rent - principal;
    }
    const depreciation = last ? input.rightOfUsePaisa - depreciated : evenDepreciation;
    depreciated += depreciation;
    rows.push({
      monthNo: firstNo + index,
      openingPaisa: balance,
      interestPaisa: interest,
      rentPaisa: rent,
      principalPaisa: principal,
      closingPaisa: balance - principal,
      depreciationPaisa: depreciation,
    });
    balance -= principal;
  });
  return rows;
}

/**
 * The month-by-month schedule of a lease of equal rents in arrears (FIN-13, D-150): its present
 * value is both the liability and the right-of-use asset.
 */
export function leaseSchedule(input: {
  readonly monthlyRentPaisa: number;
  readonly months: number;
  readonly rateBp: number;
}): { presentValuePaisa: Paisa; rows: LeaseScheduleRow[] } {
  const pv = leasePresentValue(input);
  const rents = Array.from({ length: input.months }, () => input.monthlyRentPaisa);
  return {
    presentValuePaisa: pv,
    rows: leaseScheduleOf({
      rents,
      rateBp: input.rateBp,
      liabilityPaisa: Number(pv),
      rightOfUsePaisa: Number(pv),
    }),
  };
}

/** `terminated`: ended early (D-159, Q-FIN13). */
export const LEASE_STATUSES = ["active", "ended", "terminated"] as const;

export const LEASE_CHANGE_KINDS = ["renewal", "termination"] as const;
