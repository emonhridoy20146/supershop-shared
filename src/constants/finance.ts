/**
 * Zod-free constants of `schemas/finance.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/finance.ts` re-exports them.
 */
import { addMonths } from "../dates";
import { allocate, divRoundHalfUp, paisa, parseTaka, subtractPaisa, type Paisa } from "../money";
import type {
  BankMatchCandidate,
  DepreciationBasis,
  LoanInstalment,
  LoanRepaymentMethod,
  WithholdingType,
} from "../schemas/finance";

/** FIN-01 */
export const LANDED_COST_TYPES = ["freight", "labour", "customs", "insurance", "other"] as const;

export const LANDED_COST_BASES = ["value", "qty", "weight"] as const;

/** FIN-02 / FIN-14 */
export const DEPRECIATION_METHODS = ["straight_line", "reducing_balance"] as const;

export const DEPRECIATION_BOOKS = ["accounting", "tax"] as const;

export const FIXED_ASSET_STATUSES = ["active", "disposed", "written_off"] as const;

/** FIN-03 */
export const BANK_LINE_STATUSES = ["unmatched", "matched", "ignored"] as const;

/** FIN-08 / FIN-18 */
export const WITHHOLDING_TYPES = ["vds", "tds"] as const;

/** FIN-09 / FIN-13 */
export const LOAN_TYPES = ["bank_loan", "owner_loan", "lease"] as const;

/** FIN-10 */
export const FISCAL_YEAR_STATUSES = ["open", "closing", "closed"] as const;

/** FIN-11 */
export const PETTY_CASH_ENTRY_TYPES = ["top_up", "spend", "return"] as const;

/**
 * FIN-01: how much of a receipt line's share of a landed cost goes into stock. The units still on
 * hand (at most the units received) carry their part into the average cost; the rest was already
 * sold, transferred or written off and goes to cost of goods sold. Rounded half up.
 */
export function capitalisedShare(
  allocatedPaisa: number,
  receivedMilli: number,
  onHandMilli: number,
): { capitalisedPaisa: Paisa; expensedPaisa: Paisa } {
  if (receivedMilli <= 0 || onHandMilli <= 0) {
    return { capitalisedPaisa: paisa(0), expensedPaisa: paisa(allocatedPaisa) };
  }
  const held = Math.min(onHandMilli, receivedMilli);
  const capitalised = paisa(
    Number(divRoundHalfUp(BigInt(allocatedPaisa) * BigInt(held), BigInt(receivedMilli))),
  );
  return { capitalisedPaisa: capitalised, expensedPaisa: paisa(allocatedPaisa - capitalised) };
}

/** Months from `from` to `to` (both `YYYY-MM`), counting both: 2026-01 → 2026-03 is 3. */
export function monthsInclusive(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm) + 1;
}

/**
 * FIN-02/14: depreciation from the start month through `period`, both included, never taking
 * the book below salvage. Straight line spreads `basis − salvage` evenly over the life (or at the
 * yearly rate); reducing balance takes rate ÷ 12 of the book value each month. Half-up rounding;
 * a finished straight-line life lands exactly on salvage.
 */
export function depreciationThrough(asset: DepreciationBasis, period: string): Paisa {
  const months = monthsInclusive(asset.startMonth, period);
  const depreciable = asset.basisPaisa - asset.salvagePaisa;
  if (months <= 0 || depreciable <= 0) return paisa(0);
  if (asset.method === "straight_line") {
    if (asset.lifeMonths !== null) {
      if (months >= asset.lifeMonths) return paisa(depreciable);
      return paisa(
        Number(divRoundHalfUp(BigInt(depreciable) * BigInt(months), BigInt(asset.lifeMonths))),
      );
    }
    const rate = asset.rateBp ?? 0;
    const taken = Number(
      divRoundHalfUp(BigInt(asset.basisPaisa) * BigInt(rate) * BigInt(months), 120_000n),
    );
    return paisa(Math.min(taken, depreciable));
  }
  const rate = BigInt(asset.rateBp ?? 0);
  let bookValue = BigInt(asset.basisPaisa);
  const floor = BigInt(asset.salvagePaisa);
  for (let month = 0; month < Math.min(months, 1200); month += 1) {
    const charge = divRoundHalfUp(bookValue * rate, 120_000n);
    if (charge <= 0n) break;
    bookValue = bookValue - charge < floor ? floor : bookValue - charge;
    if (bookValue === floor) break;
  }
  return paisa(Number(BigInt(asset.basisPaisa) - bookValue));
}

/** D-159 (Q-FIN1): how a loan is repaid — equal monthly instalments (EMI) or equal principal. */
export const LOAN_REPAYMENT_METHODS = ["emi", "equal_principal"] as const;

/**
 * The equal monthly instalment (EMI) of a loan: `P × r × (1 + r)ⁿ ÷ ((1 + r)ⁿ − 1)` with
 * `r` = yearly rate ÷ 12, computed exactly in BigInt and rounded half up. Without interest it is
 * the principal ÷ months (half up).
 */
export function loanEmi(input: {
  readonly principalPaisa: number;
  readonly rateBp: number;
  readonly termMonths: number;
}): Paisa {
  if (input.termMonths < 1) throw new RangeError("the term must be at least one month");
  const principal = BigInt(input.principalPaisa);
  const months = BigInt(input.termMonths);
  if (input.rateBp === 0) return paisa(Number(divRoundHalfUp(principal, months)));
  const base = 120_000n;
  const grown = base + BigInt(input.rateBp);
  const grownPower = grown ** months;
  const basePower = base ** months;
  return paisa(
    Number(
      divRoundHalfUp(
        principal * BigInt(input.rateBp) * grownPower,
        base * (grownPower - basePower),
      ),
    ),
  );
}

/**
 * FIN-09: monthly instalments, the first a month after the start, each with a month's interest on
 * the balance still owed (yearly rate ÷ 12, half up).
 * - `equal_principal`: the principal split exactly into equal parts.
 * - `emi` (D-159, Q-FIN1): the same payment every month (`loanEmi`); the principal part is what is
 *   left after interest, and the last instalment clears what remains.
 */
export function loanSchedule(input: {
  readonly principalPaisa: number;
  readonly rateBp: number;
  readonly termMonths: number;
  readonly startOn: string;
  readonly method?: LoanRepaymentMethod;
}): LoanInstalment[] {
  const method = input.method ?? "equal_principal";
  let balance = BigInt(input.principalPaisa);
  const interestOn = (owed: bigint) =>
    paisa(Number(divRoundHalfUp(owed * BigInt(input.rateBp), 120_000n)));
  if (method === "emi") {
    const payment = BigInt(loanEmi(input));
    return Array.from({ length: input.termMonths }, (_, index) => {
      const interestPaisa = interestOn(balance);
      const last = index === input.termMonths - 1;
      let principal = last ? balance : payment - BigInt(interestPaisa);
      if (principal > balance) principal = balance;
      if (principal < 0n) principal = 0n;
      balance -= principal;
      return {
        installmentNo: index + 1,
        dueOn: addMonths(input.startOn, index + 1),
        principalPaisa: paisa(Number(principal)),
        interestPaisa,
      };
    });
  }
  const principals = allocate(
    paisa(input.principalPaisa),
    Array.from({ length: input.termMonths }, () => 1),
  );
  return principals.map((principalPaisa, index) => {
    const interestPaisa = interestOn(balance);
    balance -= BigInt(principalPaisa);
    return {
      installmentNo: index + 1,
      dueOn: addMonths(input.startOn, index + 1),
      principalPaisa,
      interestPaisa,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Task 6.12: bank statement import and reconciliation (FIN-03)

/** Rows a statement file may hold. */
export const MAX_BANK_STATEMENT_ROWS = 5000;

/**
 * A statement date as banks print them: `2026-11-05`, `05/11/2026`, `05-11-2026`, `05.11.2026`
 * (day first, as in Bangladesh) or `05-Nov-2026` / `5 Nov 2026`. Returns `YYYY-MM-DD` or null.
 */
export function parseStatementDate(text: string): string | null {
  const value = text.trim();
  const months = [
    "jan",
    "feb",
    "mar",
    "apr",
    "may",
    "jun",
    "jul",
    "aug",
    "sep",
    "oct",
    "nov",
    "dec",
  ];
  let year: number;
  let month: number;
  let day: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (match) {
    [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value))) {
    [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]+(\d{4})$/.exec(value))) {
    const index = months.indexOf((match[2] ?? "").toLowerCase());
    if (index < 0) return null;
    [day, month, year] = [Number(match[1]), index + 1, Number(match[3])];
  } else {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * A statement amount: `1,25,000.50`, `-500`, `(500.00)` for a negative, an optional `Cr`/`Dr`
 * suffix (Dr negative), blank for none. Throws on anything else.
 */
export function parseStatementAmount(text: string): Paisa | null {
  let value = text.trim().replace(/\s+/g, " ");
  if (value === "" || value === "-") return null;
  let negative = false;
  const suffix = /\s*(cr|dr)\.?$/i.exec(value);
  if (suffix) {
    negative = (suffix[1] ?? "").toLowerCase() === "dr";
    value = value.slice(0, suffix.index).trim();
  }
  const bracketed = /^\((.*)\)$/.exec(value);
  if (bracketed) {
    negative = true;
    value = bracketed[1] ?? "";
  }
  const amount = parseTaka(value.replace(/^(?:BDT|Tk\.?)\s*/i, ""));
  return paisa(negative ? -Math.abs(amount) : amount);
}

/** Days between two business dates (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * FIN-03 matching rule: the same signed amount within `windowDays`; a candidate whose memo
 * carries the line's reference (cheque or transaction number) comes first, then the nearest
 * date, then the earliest. Returns the ranked candidates.
 */
export function rankBankCandidates<T extends BankMatchCandidate>(
  line: {
    readonly valueDate: string;
    readonly amountPaisa: number;
    readonly reference: string | null;
  },
  candidates: readonly T[],
  windowDays: number,
): T[] {
  const reference = line.reference?.trim().toLowerCase() ?? "";
  const scored = candidates
    .filter(
      (candidate) =>
        candidate.amountPaisa === line.amountPaisa &&
        Math.abs(daysBetween(line.valueDate, candidate.businessDate)) <= windowDays,
    )
    .map((candidate) => ({
      candidate,
      hasReference:
        reference.length >= 3 && candidate.text.toLowerCase().includes(reference) ? 0 : 1,
      gap: Math.abs(daysBetween(line.valueDate, candidate.businessDate)),
    }));
  scored.sort(
    (a, b) =>
      a.hasReference - b.hasReference ||
      a.gap - b.gap ||
      a.candidate.businessDate.localeCompare(b.candidate.businessDate) ||
      a.candidate.journalLineId.localeCompare(b.candidate.journalLineId),
  );
  return scored.map((entry) => entry.candidate);
}

/**
 * FIN-04 variance: favourable is positive — income above budget, expense below it. `usedBp` is
 * actual ÷ budget in basis points (half up), null without a budget.
 */
export function budgetVariance(
  type: "income" | "expense",
  budgetPaisa: number,
  actualPaisa: number,
): { variancePaisa: number; usedBp: number | null } {
  const variancePaisa =
    type === "income"
      ? subtractPaisa(paisa(actualPaisa), paisa(budgetPaisa))
      : subtractPaisa(paisa(budgetPaisa), paisa(actualPaisa));
  const usedBp =
    budgetPaisa === 0
      ? null
      : Number(divRoundHalfUp(BigInt(actualPaisa) * 10_000n, BigInt(budgetPaisa)));
  return { variancePaisa, usedBp };
}

/**
 * FIN-08/18: the rate a payment is withheld at — the higher rate when the supplier lacks the
 * identity the type needs (BIN for VDS, TIN for TDS) or is paid in cash, else the rate.
 */
export function withholdingRateBp(
  rule: {
    readonly type: WithholdingType;
    readonly rateBp: number;
    readonly higherRateBp: number | null;
  },
  payment: {
    readonly supplierHasBin: boolean;
    readonly supplierHasTin: boolean;
    readonly viaBank: boolean;
    /** FIN-18: the supplier's PSR covers the payment date (TDS only; assumed when not given). */
    readonly supplierHasPsr?: boolean;
  },
): number {
  const lacksId =
    rule.type === "vds"
      ? !payment.supplierHasBin
      : !payment.supplierHasTin || payment.supplierHasPsr === false;
  return rule.higherRateBp !== null && (lacksId || !payment.viaBank)
    ? rule.higherRateBp
    : rule.rateBp;
}

/** FIN-18: withheld money is deposited by the 15th of the month after the deduction. */
export function withholdingDepositDue(businessDate: string): string {
  return `${addMonths(`${businessDate.slice(0, 7)}-01`, 1).slice(0, 7)}-15`;
}

export const FISCAL_YEAR_STEPS = ["start_closing", "close"] as const;

export const ACCOUNTING_EXPORT_FORMATS = ["tally_xml", "xlsx"] as const;
