/**
 * Return and refund amounts, return window and void rules (docs/07-business-rules.md §8.6, §9;
 * POS-09, POS-10). A refund is the line's
 * net amount per unit × the quantity returned, computed on the cumulative quantity so that several
 * partial returns add up exactly to the line's net amount and never exceed it.
 */
import { businessDaysBetween } from "../dates";
import { allocate, divRoundHalfUp, paisa, roundCash } from "../money";
import type { PaymentMethod } from "./constants";
import { pointsToRestore } from "./loyalty";

/** `amount × part ÷ whole`, rounded half-up. */
export function proRata(amount: number, part: number, whole: number): number {
  for (const [label, value] of [
    ["amount", amount],
    ["part", part],
    ["whole", whole],
  ] as const) {
    if (!Number.isSafeInteger(value)) throw new RangeError(`${label} must be a safe integer`);
  }
  if (whole <= 0) throw new RangeError("whole must be positive");
  return Number(divRoundHalfUp(BigInt(amount) * BigInt(part), BigInt(whole)));
}

export interface SoldLineForReturn {
  readonly qtyMilli: number;
  /** The line's net amount after every discount share (`PricedLine.netPaisa`). */
  readonly netPaisa: number;
  readonly vatPaisa: number;
  /** `PricedLine.pointsEligiblePaisa`; 0 when unknown. */
  readonly pointsEligiblePaisa?: number;
}

/** Quantity of a sold line that can still be returned (docs/07 §9.1). */
export function returnableMilli(
  line: { readonly qtyMilli: number },
  returnedMilli: number,
): number {
  return Math.max(0, line.qtyMilli - returnedMilli);
}

/** Refund, VAT and points-eligible value of returning `returnQtyMilli` more of a sold line. */
export function refundForReturn(input: {
  readonly line: SoldLineForReturn;
  readonly returnedBeforeMilli: number;
  readonly returnQtyMilli: number;
}): { amountPaisa: number; vatPaisa: number; pointsEligiblePaisa: number } {
  const { line, returnedBeforeMilli: before, returnQtyMilli: qty } = input;
  if (!Number.isSafeInteger(qty) || qty <= 0)
    throw new RangeError("return quantity must be positive");
  if (!Number.isSafeInteger(before) || before < 0) {
    throw new RangeError("returned quantity cannot be negative");
  }
  if (before + qty > line.qtyMilli) {
    throw new RangeError("more would be returned than was sold");
  }
  const after = before + qty;
  const share = (amount: number) =>
    proRata(amount, after, line.qtyMilli) - proRata(amount, before, line.qtyMilli);
  return {
    amountPaisa: share(line.netPaisa),
    vatPaisa: share(line.vatPaisa),
    pointsEligiblePaisa: share(line.pointsEligiblePaisa ?? 0),
  };
}

/**
 * Where refunded money goes. MFS and card payments are reversed by hand outside the system (§9.4);
 * an online prepayment always goes back through its gateway (D-170).
 */
export type RefundChannel = "cash" | "store_credit" | "original_method" | "cod" | "gift_card";

/**
 * D-159 (Q-PR7): returning the paid items of a buy-X-get-Y deal while keeping the free item. After
 * the return, the kept paid units earn ⌊kept ÷ X⌋ rounds; kept free units beyond rounds × Y lose
 * their discount, which is deducted from the refund. Returning the free item later gives that
 * deduction back. Returns this return's deduction (negative = given back), given what earlier
 * returns of the sale already deducted for the deal.
 */
export function rewardDeduction(input: {
  readonly buyQtyMilli: number;
  readonly getQtyMilli: number;
  /** Paid units of the deal sold, and kept after this return. */
  readonly qualifyingSoldMilli: number;
  readonly qualifyingKeptMilli: number;
  /** Free (reward) units sold, and kept after this return. */
  readonly rewardSoldMilli: number;
  readonly rewardKeptMilli: number;
  /** The discount the free units received in total. */
  readonly rewardDiscountPaisa: number;
  readonly alreadyDeductedPaisa: number;
}): number {
  if (input.buyQtyMilli <= 0 || input.getQtyMilli <= 0) {
    throw new RangeError("the deal's quantities must be positive");
  }
  if (input.rewardSoldMilli <= 0) return -input.alreadyDeductedPaisa;
  const rounds = Math.floor(Math.max(input.qualifyingKeptMilli, 0) / input.buyQtyMilli);
  const earned = Math.min(input.rewardKeptMilli, rounds * input.getQtyMilli);
  const unearned = Math.max(input.rewardKeptMilli - earned, 0);
  const owed = proRata(input.rewardDiscountPaisa, unearned, input.rewardSoldMilli);
  return owed - input.alreadyDeductedPaisa;
}

export interface RefundPlan {
  readonly pointsRestored: number;
  readonly pointsRestoredValuePaisa: number;
  /** Taken off the customer's credit balance first (§8.6). */
  readonly creditReductionPaisa: number;
  /** Taken off the cash on delivery still to collect (an online order back before it is paid). */
  readonly codReductionPaisa: number;
  /** Money given back per original payment method and where it goes. */
  readonly refunds: readonly {
    readonly againstMethod: PaymentMethod;
    readonly to: RefundChannel;
    readonly amountPaisa: number;
  }[];
  readonly cashPaisa: number;
  readonly storeCreditPaisa: number;
  /** Put back on the gift cards the sale was paid with (D-169). */
  readonly giftCardPaisa: number;
  /** Sent back by the original MFS, card or bank method (D-159). */
  readonly originalMethodPaisa: number;
  /** Cash rounding of the cash part (positive = more cash given). */
  readonly cashRoundingPaisa: number;
}

/**
 * Splits a refund (Σ `refundForReturn` amounts of one return) over what the customer originally
 * paid: redeemed points come back in proportion, a credit sale first reduces the outstanding
 * balance, and the rest goes back by the original methods in proportion to what each can still
 * take — cash as cash, store credit as store credit, gift cards back onto the cards, MFS, card and bank payments as
 * cash, store credit or back by the original method (`nonCashRefundTo`).
 */
export function planRefund(input: {
  readonly refundPaisa: number;
  readonly sale: {
    /** Σ line net of the sale (the most that can ever be refunded for its items). */
    readonly netPaisa: number;
    readonly payments: readonly { readonly method: PaymentMethod; readonly amountPaisa: number }[];
    readonly changePaisa: number;
    readonly pointsRedeemed: number;
    readonly pointsRedeemedValuePaisa: number;
  };
  readonly previous?: {
    /** Item value refunded by earlier returns (sum of their `refundPaisa`). */
    readonly refundedPaisa: number;
    readonly pointsRestored: number;
    /** Money already given back against each original method (credit reductions under `credit`). */
    readonly byMethod: Partial<Readonly<Record<PaymentMethod, number>>>;
  };
  /** The customer's outstanding credit balance now; null = no credit account. */
  readonly creditBalancePaisa: number | null;
  /** Cash on delivery of the sale not yet collected; null or 0 = none (refunds go back in cash). */
  readonly codDuePaisa?: number | null;
  readonly nonCashRefundTo?: RefundChannel;
  /**
   * ONL-24 (D-207): everything that would go back as money — cash, by the original method or
   * as chosen for MFS and card — goes to store credit instead (the customer's wallet).
   */
  readonly allToStoreCredit?: boolean;
  /** Round the cash part to this step (`sales.cashRoundingStepPaisa`); null = exact. */
  readonly cashRoundingStepPaisa?: number | null;
}): RefundPlan {
  const { refundPaisa, sale } = input;
  if (!Number.isSafeInteger(refundPaisa) || refundPaisa < 0) {
    throw new RangeError("refund must be a non-negative integer");
  }
  const previous = input.previous ?? { refundedPaisa: 0, pointsRestored: 0, byMethod: {} };
  if (previous.refundedPaisa + refundPaisa > sale.netPaisa) {
    throw new RangeError("more would be refunded than the sale's items are worth");
  }

  const pointsRestored = pointsToRestore({
    redeemedPoints: sale.pointsRedeemed,
    saleNetPaisa: sale.netPaisa,
    refundedPaisa: previous.refundedPaisa + refundPaisa,
    alreadyRestoredPoints: previous.pointsRestored,
  });
  const valuePerPoint =
    sale.pointsRedeemed > 0 ? sale.pointsRedeemedValuePaisa / sale.pointsRedeemed : 0;
  if (!Number.isSafeInteger(valuePerPoint))
    throw new RangeError("points value per point must be whole paisa");
  const pointsRestoredValuePaisa = Math.min(refundPaisa, pointsRestored * valuePerPoint);
  let money = refundPaisa - pointsRestoredValuePaisa;

  const original = new Map<PaymentMethod, number>();
  for (const payment of sale.payments) {
    if (payment.method === "points") continue;
    original.set(payment.method, (original.get(payment.method) ?? 0) + payment.amountPaisa);
  }
  if (original.has("cash")) {
    original.set("cash", Math.max(0, (original.get("cash") ?? 0) - sale.changePaisa));
  }
  const left = (method: PaymentMethod) =>
    Math.max(0, (original.get(method) ?? 0) - (previous.byMethod[method] ?? 0));

  let creditReductionPaisa = 0;
  if (original.has("credit") && input.creditBalancePaisa !== null) {
    creditReductionPaisa = Math.max(0, Math.min(money, input.creditBalancePaisa));
    money -= creditReductionPaisa;
  }

  const methods = [...original.keys()].sort();
  const weights = methods.map((method) =>
    method === "credit" ? Math.max(0, left(method) - creditReductionPaisa) : left(method),
  );
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  // Nothing left to send back by the original methods (e.g. paid on credit, since settled): cash.
  const shares =
    money > 0 && totalWeight > 0 ? allocate(paisa(money), weights) : methods.map(() => 0);
  const nonCashTo = input.nonCashRefundTo ?? "cash";
  const channelOf = (method: PaymentMethod): RefundChannel =>
    method === "cash" || method === "credit"
      ? "cash"
      : method === "store_credit"
        ? "store_credit"
        : method === "gift_card"
          ? "gift_card"
          : method === "online"
            ? "original_method"
            : nonCashTo;
  // Cash on delivery not yet collected is simply asked for less; what was collected goes back
  // in cash.
  let codRoom = Math.max(0, input.codDuePaisa ?? 0);
  type Refund = RefundPlan["refunds"][number];
  const refunds = methods
    .flatMap((method, at): Refund[] => {
      const amount = shares[at] ?? 0;
      if (method !== "cod")
        return [{ againstMethod: method, to: channelOf(method), amountPaisa: amount }];
      const reduced = Math.min(amount, codRoom);
      codRoom -= reduced;
      return [
        { againstMethod: method, to: "cod", amountPaisa: reduced },
        { againstMethod: method, to: "cash", amountPaisa: amount - reduced },
      ];
    })
    .filter((refund) => refund.amountPaisa > 0);
  if (money > 0 && totalWeight === 0) {
    refunds.push({ againstMethod: "cash", to: "cash", amountPaisa: money });
  }
  if (input.allToStoreCredit) {
    refunds.forEach((refund, at) => {
      if (refund.to === "cod" || refund.to === "gift_card") return;
      refunds[at] = { ...refund, to: "store_credit" };
    });
  }

  const cashExact = refunds
    .filter((r) => r.to === "cash")
    .reduce((sum, r) => sum + r.amountPaisa, 0);
  const step = input.cashRoundingStepPaisa ?? null;
  const cashRoundingPaisa =
    step === null || cashExact === 0 ? 0 : roundCash(paisa(cashExact), step).adjustment;
  return {
    pointsRestored,
    pointsRestoredValuePaisa,
    creditReductionPaisa,
    codReductionPaisa: refunds
      .filter((r) => r.to === "cod")
      .reduce((sum, r) => sum + r.amountPaisa, 0),
    refunds,
    cashPaisa: cashExact + cashRoundingPaisa,
    storeCreditPaisa: refunds
      .filter((r) => r.to === "store_credit")
      .reduce((sum, r) => sum + r.amountPaisa, 0),
    giftCardPaisa: refunds
      .filter((r) => r.to === "gift_card")
      .reduce((sum, r) => sum + r.amountPaisa, 0),
    originalMethodPaisa: refunds
      .filter((r) => r.to === "original_method")
      .reduce((sum, r) => sum + r.amountPaisa, 0),
    cashRoundingPaisa,
  };
}

/**
 * Return window (docs/07 §9.3): days since the sale's business date; beyond the branch setting
 * (`sales.returnWindowDays`, default 7) a manager PIN is needed. A return before the sale's date
 * (a clock problem) is never allowed silently.
 */
export function returnWindowStatus(input: {
  readonly saleBusinessDate: string;
  readonly today: string;
  readonly windowDays: number;
}): { readonly daysSinceSale: number; readonly needsApproval: boolean } {
  if (!Number.isSafeInteger(input.windowDays) || input.windowDays < 0) {
    throw new RangeError("the return window must be a non-negative integer");
  }
  const daysSinceSale = businessDaysBetween(input.saleBusinessDate, input.today);
  return { daysSinceSale, needsApproval: daysSinceSale < 0 || daysSinceSale > input.windowDays };
}

/**
 * Void rules (docs/07 §9.6): before payment the cashier may void with a reason; after payment only
 * on the sale's business date with a manager PIN; later the sale must be returned instead.
 */
export function voidRule(input: {
  readonly paid: boolean;
  readonly saleBusinessDate: string;
  readonly today: string;
}): "cashier_with_reason" | "manager_pin" | "use_return" {
  if (!input.paid) return "cashier_with_reason";
  return businessDaysBetween(input.saleBusinessDate, input.today) === 0
    ? "manager_pin"
    : "use_return";
}
