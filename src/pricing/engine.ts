/**
 * `priceCart()` — the one pricing function (docs/02-architecture.md §6, docs/07 §1–§5, §11).
 *
 * Order of calculation (docs/07 §3–§5):
 *   unit price (branch/zone/base → tier/customer price → MRP cap)
 *   → × quantity → one line promotion, member discount or manual line discount
 *   → bill promotions, coupons, tender offers → manual bill discount (spread with `allocate()`)
 *   → VAT per line from the inclusive net → cash rounding if cash is paid → payments and change.
 */
import { businessDateOf } from "../dates";
import {
  addPaisa,
  allocate,
  formatBDT,
  lineAmount,
  paisa,
  percentOf,
  roundCash,
  vatFromInclusive,
  type MilliQty,
} from "../money";
import { normalizeCouponCode } from "../schemas/promotions";
import { runBillPromotions, spreadBillDiscount, type BillGift } from "./bill-phase";
import type { AddedPrice, ResolveAdded } from "./group";
import { PRICING_ENGINE_VERSION, pricingHash } from "./hash-input";
import { issue } from "./issues";
import { runLinePhase, type AddedLine, type LineAssignment, type WorkLine } from "./line-phase";
import { pointsEarned } from "./loyalty";
import {
  compilePromotion,
  compileTargets,
  isPromotionEligible,
  matchesTargets,
  type CompiledPromotion,
} from "./matching";
import { resolveUnitPrice } from "./unit-price";
import type {
  AppliedPromotion,
  BillDiscountApplied,
  CartPayment,
  DiscountKind,
  ManualDiscount,
  PricedCharge,
  PricedLine,
  PricedPayment,
  PriceSource,
  PricingCart,
  PricingCoupon,
  PricingCustomer,
  PricingIssue,
  PricingItem,
  PricingResult,
  PricingRules,
  PricingSavings,
  PricingSnapshot,
  RewardHint,
  VatSummaryRow,
} from "./types";

export { PRICING_ENGINE_VERSION } from "./hash-input";

const LINE_TYPES = new Set(["percent", "amount", "fixed_price"]);
const BILL_TYPES = new Set(["bill_discount"]);

// ---------------------------------------------------------------------------------------------
// Input checks: malformed data is a programming error (RangeError); business problems are issues.

function int(value: number, label: string, min = 0): void {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new RangeError(`${label} must be an integer ≥ ${min}, got ${value}`);
  }
}

function checkManual(discount: ManualDiscount | null | undefined, label: string): void {
  if (!discount) return;
  if (discount.kind === "percent") {
    int(discount.percentBp, `${label} percentBp`);
    if (discount.percentBp > 10_000) throw new RangeError(`${label} cannot exceed 100%`);
  } else {
    int(discount.amountPaisa, `${label} amountPaisa`);
  }
}

function checkInputs(cart: PricingCart, snapshot: PricingSnapshot, rules: PricingRules): number {
  const atMs = Date.parse(cart.at);
  if (Number.isNaN(atMs)) throw new RangeError(`invalid sale instant: "${cart.at}"`);
  int(rules.cashRoundingStepPaisa, "cashRoundingStepPaisa", 1);
  int(rules.discountLimits.lineBp, "discountLimits.lineBp");
  int(rules.discountLimits.billBp, "discountLimits.billBp");
  for (const item of snapshot.items) {
    int(item.basePricePaisa, `${item.sku} basePricePaisa`);
    int(item.vatRateBp, `${item.sku} vatRateBp`);
    for (const price of [
      item.zonePricePaisa,
      item.branchPricePaisa,
      item.mrpPaisa,
      item.governmentMaxPricePaisa,
    ]) {
      if (price != null) int(price, `${item.sku} price`);
    }
    for (const batch of item.batches ?? []) {
      if (batch.mrpPaisa !== null) int(batch.mrpPaisa, `${item.sku} batch MRP`);
      if (batch.markdownPricePaisa != null) {
        int(batch.markdownPricePaisa, `${item.sku} markdown price`);
      }
    }
    for (const entry of [
      ...(item.tiers ?? []),
      ...(item.groupPrices ?? []),
      ...(item.priceListPrices ?? []),
    ]) {
      int(entry.pricePaisa, `${item.sku} quantity price`);
      int(entry.minQtyMilli ?? 0, `${item.sku} quantity price minimum`);
    }
  }
  for (const line of cart.lines) {
    if (!Number.isSafeInteger(line.qtyMilli))
      throw new RangeError(`line ${line.id} quantity must be an integer`);
    if (line.labelPricePaisa != null) int(line.labelPricePaisa, `line ${line.id} labelPricePaisa`);
    if (line.priceOverride) int(line.priceOverride.pricePaisa, `line ${line.id} price override`);
    checkManual(line.manualDiscount, `line ${line.id} discount`);
  }
  checkManual(cart.billDiscount, "bill discount");
  for (const charge of cart.charges ?? []) {
    int(charge.amountPaisa, `charge ${charge.id} amountPaisa`);
    int(charge.vatRateBp, `charge ${charge.id} vatRateBp`);
  }
  if (cart.customerId && snapshot.customer?.id !== cart.customerId) {
    throw new RangeError("the snapshot customer does not match the cart's customer");
  }
  return atMs;
}

// ---------------------------------------------------------------------------------------------
// Coupons (PRC-07)

interface CouponCheck {
  /** Promotion id → the coupon code that unlocks it. */
  readonly unlocked: Map<string, string>;
  readonly entered: PricingCoupon[];
}

function checkCoupons(
  cart: PricingCart,
  snapshot: PricingSnapshot,
  customer: PricingCustomer | null,
  atMs: number,
  issues: PricingIssue[],
): CouponCheck {
  const byCode = new Map((snapshot.coupons ?? []).map((c) => [normalizeCouponCode(c.code), c]));
  const promotionIds = new Set(snapshot.promotions.map((p) => p.id));
  const unlocked = new Map<string, string>();
  const entered: PricingCoupon[] = [];
  const codes = [...new Set((cart.couponCodes ?? []).map(normalizeCouponCode))];
  for (const code of codes) {
    const coupon = byCode.get(code);
    const reject = (code_: Parameters<typeof issue>[0], message: string) =>
      issues.push(issue(code_, message, { couponCode: code }));
    if (!coupon || coupon.isActive === false || !promotionIds.has(coupon.promotionId)) {
      reject("COUPON_INVALID", `Coupon ${code} is not valid`);
      continue;
    }
    entered.push(coupon);
    if (
      (coupon.validFrom != null && atMs < Date.parse(coupon.validFrom)) ||
      (coupon.validTo != null && atMs >= Date.parse(coupon.validTo))
    ) {
      reject("COUPON_INVALID", `Coupon ${code} is not valid at this time`);
    } else if (
      (coupon.remainingUses != null && coupon.remainingUses <= 0) ||
      (coupon.remainingUsesForCustomer != null && coupon.remainingUsesForCustomer <= 0)
    ) {
      reject("COUPON_USED_UP", `Coupon ${code} has been used up`);
    } else if (
      customer === null &&
      (coupon.requiresCustomer === true ||
        coupon.customerId != null ||
        coupon.remainingUsesForCustomer != null)
    ) {
      reject("COUPON_NEEDS_CUSTOMER", `Coupon ${code} needs the customer's phone number`);
    } else if (
      coupon.customerId != null &&
      customer !== null &&
      coupon.customerId !== customer.id
    ) {
      reject("COUPON_INVALID", `Coupon ${code} was issued to another customer`);
    } else if (unlocked.has(coupon.promotionId)) {
      reject("COUPON_INVALID", `Coupon ${code} is for an offer already unlocked by another coupon`);
    } else {
      unlocked.set(coupon.promotionId, code);
    }
  }
  return { unlocked, entered };
}

// ---------------------------------------------------------------------------------------------
// Payments (POS-05)

function validPayments(cart: PricingCart, issues: PricingIssue[]): CartPayment[] {
  return (cart.payments ?? []).filter((payment) => {
    const amount = payment.method === "points" ? payment.points : payment.amountPaisa;
    const ok = Number.isSafeInteger(amount) && amount > 0;
    if (!ok) issues.push(issue("PAYMENT_INVALID", "A payment must be a whole amount above zero"));
    return ok;
  });
}

// ---------------------------------------------------------------------------------------------
// Lines

function buildWorkLines(input: {
  cart: PricingCart;
  items: ReadonlyMap<string, PricingItem>;
  customer: PricingCustomer | null;
  businessDate: string;
  issues: PricingIssue[];
}): WorkLine[] {
  const { cart, items, issues } = input;
  const usable = cart.lines.filter((line) => {
    if (line.qtyMilli <= 0) {
      issues.push(issue("QTY_INVALID", "Quantity must be more than zero", { lineId: line.id }));
      return false;
    }
    if (!items.has(line.variantId)) {
      issues.push(issue("UNKNOWN_ITEM", "This item is not in the price list", { lineId: line.id }));
      return false;
    }
    return true;
  });
  const aggregate = new Map<string, number>();
  for (const line of usable) {
    if (line.priceOverride || line.labelPricePaisa != null) continue;
    aggregate.set(line.variantId, (aggregate.get(line.variantId) ?? 0) + line.qtyMilli);
  }
  return usable.map((line, index) => {
    const item = items.get(line.variantId) as PricingItem;
    const lineId = line.id;
    if (item.saleType === "piece" && line.qtyMilli % 1000 !== 0) {
      issues.push(issue("QTY_NOT_WHOLE", `${item.name} is sold in whole pieces`, { lineId }));
    }
    if (item.status === "blocked" || item.saleBlockedReason) {
      issues.push(
        issue("PRODUCT_BLOCKED", item.saleBlockedReason ?? `${item.name} is blocked from sale`, {
          lineId,
        }),
      );
    }
    const batchId = line.batchId ?? null;
    if (batchId !== null) {
      const batch = item.batches?.find((b) => b.batchId === batchId);
      if (!batch) issues.push(issue("UNKNOWN_BATCH", `${item.name}: unknown batch`, { lineId }));
      else if (batch.expiryDate !== null && batch.expiryDate < input.businessDate) {
        issues.push(
          issue("BATCH_EXPIRED", `${item.name}: this batch expired on ${batch.expiryDate}`, {
            lineId,
          }),
        );
      }
    }
    const price = resolveUnitPrice({
      item,
      line,
      batchId,
      aggregateQtyMilli: aggregate.get(line.variantId) ?? line.qtyMilli,
      customer: input.customer,
    });
    issues.push(...price.issues);
    const qty = line.qtyMilli as MilliQty;
    let gross: number = lineAmount(paisa(price.unitPricePaisa), qty);
    if (line.labelPricePaisa != null) {
      gross = line.labelPricePaisa;
      if (price.mrpPaisa !== null) gross = Math.min(gross, lineAmount(paisa(price.mrpPaisa), qty));
    }
    const promotable =
      !line.manualDiscount &&
      !line.priceOverride &&
      item.promotionExcluded !== true &&
      item.discountRestricted !== true &&
      gross > 0;
    return {
      index,
      cartLine: line,
      item,
      qtyMilli: line.qtyMilli,
      batchId,
      price,
      grossPaisa: gross,
      promotable,
    };
  });
}

/** Manual line discount (PRC-06): its amount, or 0 when refused. */
function manualLineDiscount(line: WorkLine, rules: PricingRules, issues: PricingIssue[]): number {
  const discount = line.cartLine.manualDiscount;
  if (!discount) return 0;
  const lineId = line.cartLine.id;
  if (line.item.discountRestricted === true) {
    issues.push(issue("DISCOUNT_RESTRICTED", `${line.item.name} cannot be discounted`, { lineId }));
    return 0;
  }
  const gross = line.grossPaisa;
  const amount =
    discount.kind === "percent"
      ? percentOf(paisa(gross), discount.percentBp)
      : discount.amountPaisa;
  if (amount > gross) {
    issues.push(
      issue("DISCOUNT_TOO_LARGE", `${line.item.name}: the discount is more than the line`, {
        lineId,
      }),
    );
    return 0;
  }
  const { lineBp, linePaisa } = rules.discountLimits;
  if (amount * 10_000 > gross * lineBp || (linePaisa != null && amount > linePaisa)) {
    issues.push(
      issue("DISCOUNT_LIMIT", `${line.item.name}: the discount is above your limit`, {
        lineId,
        approved: Boolean(discount.approvalId),
      }),
    );
  }
  return amount;
}

interface DraftLine {
  readonly lineId: string;
  readonly sourceLineId: string | null;
  readonly item: PricingItem;
  readonly batchId: string | null;
  readonly qtyMilli: number;
  readonly listUnitPricePaisa: number;
  readonly unitPricePaisa: number;
  readonly priceSource: PriceSource;
  readonly mrpPaisa: number | null;
  readonly grossPaisa: number;
  readonly promotion: CompiledPromotion | null;
  readonly kind: DiscountKind | null;
  readonly lineDiscountPaisa: number;
  readonly isReward: boolean;
}

const lineTotal = (line: DraftLine) => line.grossPaisa - line.lineDiscountPaisa;

function addedDraft(
  id: string,
  promotion: CompiledPromotion,
  added: { variantId: string; qtyMilli: number; price: AddedPrice; discountPaisa: number },
): DraftLine {
  return {
    lineId: id,
    sourceLineId: null,
    item: added.price.item,
    batchId: null,
    qtyMilli: added.qtyMilli,
    listUnitPricePaisa: added.price.listUnitPricePaisa,
    unitPricePaisa: added.price.unitPricePaisa,
    priceSource: added.price.priceSource,
    mrpPaisa: added.price.mrpPaisa,
    grossPaisa: added.price.grossPaisa,
    promotion,
    kind: promotion.kind,
    lineDiscountPaisa: Math.min(added.discountPaisa, added.price.grossPaisa),
    isReward: true,
  };
}

/** Work lines plus their promotion, split into paid and reward parts, plus added reward lines. */
function draftLines(
  lines: readonly WorkLine[],
  assignments: readonly LineAssignment[],
  manual: readonly number[],
  added: readonly AddedLine[],
): DraftLine[] {
  const drafts: DraftLine[] = [];
  for (const line of lines) {
    const assignment = assignments[line.index] ?? {
      promotion: null,
      kind: null,
      discountPaisa: 0,
      reward: null,
    };
    const manualAmount = manual[line.index] ?? 0;
    const base = {
      sourceLineId: line.cartLine.id,
      item: line.item,
      batchId: line.batchId,
      listUnitPricePaisa: line.price.listUnitPricePaisa,
      unitPricePaisa: line.price.unitPricePaisa,
      priceSource: line.price.priceSource,
      mrpPaisa: line.price.mrpPaisa,
    };
    const reward = assignment.reward;
    if (manualAmount > 0) {
      drafts.push({
        ...base,
        lineId: line.cartLine.id,
        qtyMilli: line.qtyMilli,
        grossPaisa: line.grossPaisa,
        promotion: null,
        kind: "manual",
        lineDiscountPaisa: manualAmount,
        isReward: false,
      });
      continue;
    }
    const paidQty = line.qtyMilli - (reward?.qtyMilli ?? 0);
    if (paidQty > 0) {
      const discount = assignment.discountPaisa;
      drafts.push({
        ...base,
        lineId: line.cartLine.id,
        qtyMilli: paidQty,
        grossPaisa: line.grossPaisa - (reward?.grossPaisa ?? 0),
        promotion: assignment.promotion,
        kind: discount > 0 ? assignment.kind : null,
        lineDiscountPaisa: discount,
        isReward: false,
      });
    }
    if (reward) {
      drafts.push({
        ...base,
        lineId: paidQty > 0 ? `${line.cartLine.id}:reward` : line.cartLine.id,
        qtyMilli: reward.qtyMilli,
        grossPaisa: reward.grossPaisa,
        promotion: assignment.promotion,
        kind: assignment.kind,
        lineDiscountPaisa: reward.discountPaisa,
        isReward: true,
      });
    }
  }
  for (const entry of added)
    drafts.push(addedDraft(`reward:${entry.promotion.promotion.id}`, entry.promotion, entry));
  return drafts;
}

// ---------------------------------------------------------------------------------------------
// The engine

interface Prepared {
  readonly atMs: number;
  readonly businessDate: string;
  readonly items: ReadonlyMap<string, PricingItem>;
  readonly customer: PricingCustomer | null;
  readonly payments: CartPayment[];
  readonly coupons: CouponCheck;
  readonly eligible: CompiledPromotion[];
  readonly resolveAdded: ResolveAdded;
  readonly declined: ReadonlySet<string>;
}

function prepare(
  cart: PricingCart,
  snapshot: PricingSnapshot,
  rules: PricingRules,
  issues: PricingIssue[],
): Prepared {
  const atMs = checkInputs(cart, snapshot, rules);
  const items = new Map<string, PricingItem>();
  for (const item of snapshot.items) {
    if (items.has(item.variantId))
      throw new RangeError(`variant ${item.variantId} is in the snapshot twice`);
    items.set(item.variantId, item);
  }
  const customer = cart.customerId ? (snapshot.customer ?? null) : null;
  const payments = validPayments(cart, issues);
  const coupons = checkCoupons(cart, snapshot, customer, atMs, issues);
  const loyalty = rules.loyalty ?? null;
  const pointsValue = (points: number) => (loyalty ? points * loyalty.redeemValuePaisa : 0);
  const eligible = [...snapshot.promotions]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .filter((promotion) =>
      isPromotionEligible({
        promotion,
        cart,
        atMs,
        customer,
        unlockedByCoupon: coupons.unlocked.has(promotion.id),
        payments,
        pointsValue,
      }),
    )
    .map((promotion) => compilePromotion(promotion, coupons.unlocked.get(promotion.id) ?? null));
  const resolveAdded: ResolveAdded = (variantId, qtyMilli) => {
    const item = items.get(variantId);
    if (!item || item.status === "blocked" || item.saleBlockedReason) return null;
    const price = resolveUnitPrice({
      item,
      line: { id: `reward:${variantId}` },
      batchId: null,
      aggregateQtyMilli: qtyMilli,
      customer,
    });
    return {
      item,
      listUnitPricePaisa: price.listUnitPricePaisa,
      unitPricePaisa: price.unitPricePaisa,
      priceSource: price.priceSource,
      mrpPaisa: price.mrpPaisa,
      grossPaisa: lineAmount(paisa(price.unitPricePaisa), qtyMilli as MilliQty),
    };
  };
  return {
    atMs,
    businessDate: businessDateOf(new Date(atMs)),
    items,
    customer,
    payments,
    coupons,
    eligible,
    resolveAdded,
    declined: new Set(cart.declinedRewardPromotionIds ?? []),
  };
}

/** Does a promotion concern any item of the cart (for the hash's list of inputs)? */
function touchesCart(compiled: CompiledPromotion, items: readonly PricingItem[]): boolean {
  const { promotion } = compiled;
  const { config } = promotion;
  if (config.type === "bill_discount" || promotion.appliesToAll) return true;
  const sets = [compiled.targets];
  if (config.type === "buy_x_get_y") sets.push(compileTargets(config.rewardTargets));
  if (config.type === "bundle_price")
    sets.push(compileTargets(config.components.map((c) => c.target)));
  return items.some((item) => sets.some((set) => matchesTargets(item, set)));
}

export function priceCart(
  cart: PricingCart,
  snapshot: PricingSnapshot,
  rules: PricingRules,
): PricingResult {
  const issues: PricingIssue[] = [];
  const ctx = prepare(cart, snapshot, rules, issues);
  const lines = buildWorkLines({
    cart,
    items: ctx.items,
    customer: ctx.customer,
    businessDate: ctx.businessDate,
    issues,
  });
  const manual = lines.map((line) => manualLineDiscount(line, rules, issues));

  // Line promotions, dropping coupon offers whose minimum bill the cart does not reach.
  const excluded = new Set<string>();
  const couponOf = (compiled: CompiledPromotion) =>
    ctx.coupons.entered.find((c) => normalizeCouponCode(c.code) === compiled.couponCode) ?? null;
  let phase: ReturnType<typeof runLinePhase>;
  let drafts: DraftLine[];
  for (;;) {
    const active = ctx.eligible.filter((p) => !excluded.has(p.promotion.id));
    phase = runLinePhase({
      lines,
      linePromotions: active.filter((p) => LINE_TYPES.has(p.promotion.config.type)),
      groupPromotions: active.filter(
        (p) => !LINE_TYPES.has(p.promotion.config.type) && !BILL_TYPES.has(p.promotion.config.type),
      ),
      customer: ctx.customer,
      resolveAdded: ctx.resolveAdded,
      declined: ctx.declined,
    });
    drafts = draftLines(lines, phase.assignments, manual, phase.added);
    const billBefore = drafts.reduce((sum, line) => sum + lineTotal(line), 0);
    const failing = active.filter((compiled) => {
      const coupon = compiled.couponCode ? couponOf(compiled) : null;
      if (!coupon || BILL_TYPES.has(compiled.promotion.config.type)) return false;
      const own = drafts
        .filter((line) => line.promotion === compiled)
        .reduce((sum, line) => sum + line.lineDiscountPaisa, 0);
      return billBefore + own < coupon.minBillPaisa;
    });
    if (failing.length === 0) break;
    for (const compiled of failing) {
      excluded.add(compiled.promotion.id);
      issues.push(minBillIssue(compiled, couponOf(compiled)));
    }
  }

  // Bill promotions, coupons and tender offers.
  const billBefore = drafts.reduce((sum, line) => sum + lineTotal(line), 0);
  const billPromotions = ctx.eligible.filter((compiled) => {
    if (!BILL_TYPES.has(compiled.promotion.config.type)) return false;
    const coupon = compiled.couponCode ? couponOf(compiled) : null;
    if (coupon && billBefore < coupon.minBillPaisa) {
      excluded.add(compiled.promotion.id);
      issues.push(minBillIssue(compiled, coupon));
      return false;
    }
    return true;
  });
  const bill = runBillPromotions({
    lines: drafts.map((line) => ({ item: line.item, lineTotalPaisa: lineTotal(line) })),
    promotions: billPromotions,
    resolveAdded: ctx.resolveAdded,
    declined: ctx.declined,
  });
  const billShares = drafts.map((_, index) =>
    bill.applied.reduce((sum, applied) => sum + (applied.shares[index] ?? 0), 0),
  );
  const billDiscounts: BillDiscountApplied[] = bill.applied
    .filter((applied) => applied.amountPaisa > 0)
    .map((applied) => ({
      kind: applied.promotion.kind === "coupon" ? "coupon" : "promotion",
      promotionId: applied.promotion.promotion.id,
      couponCode: applied.promotion.couponCode,
      amountPaisa: applied.amountPaisa,
    }));

  // Manual bill discount (PRC-06), on what the promotions left; never on restricted items.
  if (cart.billDiscount) {
    const amount = manualBillDiscount(cart.billDiscount, drafts, bill.remaining, rules, issues);
    if (amount > 0) {
      const eligibleIndexes = drafts.flatMap((line, index) =>
        line.item.discountRestricted === true ? [] : [index],
      );
      const shares = spreadBillDiscount(amount, eligibleIndexes, bill.remaining);
      shares.forEach((share, index) => {
        billShares[index] = (billShares[index] ?? 0) + share;
      });
      billDiscounts.push({
        kind: "manual",
        promotionId: null,
        couponCode: null,
        amountPaisa: amount,
      });
    }
  }

  const gifts: BillGift[] = bill.applied.flatMap((applied) => (applied.gift ? [applied.gift] : []));
  for (const gift of gifts) {
    drafts.push(addedDraft(`gift:${gift.promotion.promotion.id}`, gift.promotion, gift));
    billShares.push(0);
  }

  return finishResult({
    cart,
    snapshot,
    rules,
    ctx,
    lines,
    drafts,
    billShares,
    billDiscounts,
    billApplied: bill.applied,
    groups: phase.groups,
    hints: [...phase.hints, ...bill.hints],
    excluded,
    issues,
  });
}

function minBillIssue(compiled: CompiledPromotion, coupon: PricingCoupon | null): PricingIssue {
  const code = compiled.couponCode ?? "";
  return issue(
    "COUPON_MIN_BILL",
    `Coupon ${code} needs a bill of at least ${formatBDT(paisa(coupon?.minBillPaisa ?? 0))}`,
    {
      couponCode: code,
      promotionId: compiled.promotion.id,
    },
  );
}

function manualBillDiscount(
  discount: ManualDiscount,
  drafts: readonly DraftLine[],
  remaining: readonly number[],
  rules: PricingRules,
  issues: PricingIssue[],
): number {
  const base = drafts.reduce(
    (sum, line, index) =>
      sum + (line.item.discountRestricted === true ? 0 : (remaining[index] ?? 0)),
    0,
  );
  const amount =
    discount.kind === "percent" ? percentOf(paisa(base), discount.percentBp) : discount.amountPaisa;
  if (amount === 0) return 0;
  if (amount > base) {
    const restricted = drafts.some((line) => line.item.discountRestricted === true);
    issues.push(
      restricted && base === 0
        ? issue("DISCOUNT_RESTRICTED", "The items on this bill cannot be discounted")
        : issue("DISCOUNT_TOO_LARGE", "The bill discount is more than the bill"),
    );
    return 0;
  }
  const { billBp, billPaisa } = rules.discountLimits;
  if (amount * 10_000 > base * billBp || (billPaisa != null && amount > billPaisa)) {
    issues.push(
      issue("DISCOUNT_LIMIT", "The bill discount is above your limit", {
        approved: Boolean(discount.approvalId),
      }),
    );
  }
  return amount;
}

// ---------------------------------------------------------------------------------------------
// VAT, payments, points, summaries, hash

function finishResult(input: {
  cart: PricingCart;
  snapshot: PricingSnapshot;
  rules: PricingRules;
  ctx: Prepared;
  lines: readonly WorkLine[];
  drafts: readonly DraftLine[];
  billShares: readonly number[];
  billDiscounts: BillDiscountApplied[];
  billApplied: ReturnType<typeof runBillPromotions>["applied"];
  groups: ReturnType<typeof runLinePhase>["groups"];
  hints: RewardHint[];
  excluded: ReadonlySet<string>;
  issues: PricingIssue[];
}): PricingResult {
  const { cart, rules, ctx, drafts, billShares, issues } = input;
  const vatRate = (item: PricingItem) =>
    rules.vatRegistered && item.vatExempt !== true ? item.vatRateBp : 0;

  const nets = drafts.map((line, index) => lineTotal(line) - (billShares[index] ?? 0));
  const charges: PricedCharge[] = (cart.charges ?? []).map((charge) => {
    const rate = rules.vatRegistered ? charge.vatRateBp : 0;
    return {
      chargeId: charge.id,
      type: charge.type,
      name: charge.name,
      amountPaisa: charge.amountPaisa,
      vatRateBp: rate,
      vatPaisa: vatFromInclusive(paisa(charge.amountPaisa), rate),
    };
  });
  const itemsNet = nets.reduce((sum, net) => sum + net, 0);
  const chargesPaisa = charges.reduce((sum, charge) => sum + charge.amountPaisa, 0);
  const netPaisa = itemsNet + chargesPaisa;

  const settlement = settle({
    netPaisa,
    payments: ctx.payments,
    rules,
    customer: ctx.customer,
    issues,
  });

  // Loyalty (docs/07 §11.1): not earned on the part paid with points or on excluded items.
  const loyalty = rules.loyalty ?? null;
  const pointsShares = spreadPointsPayment(settlement.pointsValuePaisa, [
    ...nets,
    ...charges.map((c) => c.amountPaisa),
  ]);
  const pointsEligible = drafts.map((line, index) =>
    loyalty === null || line.item.pointsExcluded === true
      ? 0
      : (nets[index] ?? 0) - (pointsShares[index] ?? 0),
  );
  const eligiblePaisa = pointsEligible.reduce((sum, value) => sum + value, 0);
  const earned =
    loyalty !== null && ctx.customer !== null && ctx.customer.earnsPoints !== false
      ? pointsEarned(eligiblePaisa, loyalty, ctx.customer.earnMultiplierBp ?? 10_000)
      : 0;

  const pricedLines: PricedLine[] = drafts.map((line, index) => {
    const net = nets[index] ?? 0;
    const rate = vatRate(line.item);
    return {
      lineId: line.lineId,
      sourceLineId: line.sourceLineId,
      lineNo: index + 1,
      variantId: line.item.variantId,
      sku: line.item.sku,
      name: line.item.name,
      batchId: line.batchId,
      qtyMilli: line.qtyMilli,
      listUnitPricePaisa: line.listUnitPricePaisa,
      unitPricePaisa: line.unitPricePaisa,
      priceSource: line.priceSource,
      mrpPaisa: line.mrpPaisa,
      grossPaisa: line.grossPaisa,
      promotionId: line.promotion?.promotion.id ?? null,
      lineDiscountPaisa: line.lineDiscountPaisa,
      lineDiscountKind: line.lineDiscountPaisa > 0 ? line.kind : null,
      isReward: line.isReward,
      lineTotalPaisa: lineTotal(line),
      billDiscountPaisa: billShares[index] ?? 0,
      netPaisa: net,
      vatRateBp: rate,
      vatExempt: line.item.vatExempt === true,
      vatPaisa: vatFromInclusive(paisa(net), rate),
      pointsEligiblePaisa: pointsEligible[index] ?? 0,
    };
  });

  checkPurchaseLimits(pricedLines, ctx, issues);
  const promotions = appliedPromotions(pricedLines, drafts, input.groups, input.billApplied);
  for (const coupon of ctx.coupons.entered) {
    const code = normalizeCouponCode(coupon.code);
    if (
      ctx.coupons.unlocked.get(coupon.promotionId) !== code ||
      input.excluded.has(coupon.promotionId)
    )
      continue;
    if (!promotions.some((promotion) => promotion.promotionId === coupon.promotionId)) {
      issues.push(
        issue("COUPON_NOT_APPLICABLE", `Coupon ${code} gives nothing on this bill`, {
          couponCode: code,
          promotionId: coupon.promotionId,
        }),
      );
    }
  }

  const subtotalPaisa = pricedLines.reduce((sum, line) => sum + line.grossPaisa, 0);
  const lineDiscountPaisa = pricedLines.reduce((sum, line) => sum + line.lineDiscountPaisa, 0);
  const billDiscountPaisa = pricedLines.reduce((sum, line) => sum + line.billDiscountPaisa, 0);
  const vatPaisa = addPaisa(
    ...pricedLines.map((line) => paisa(line.vatPaisa)),
    ...charges.map((charge) => paisa(charge.vatPaisa)),
  );

  const blocked = issues.some((entry) => entry.severity === "error");
  const needsApproval = issues.some(
    (entry) => entry.severity === "approval" && entry.approved !== true,
  );
  const fullyPaid = settlement.balanceDuePaisa === 0;
  const considered = ctx.eligible.filter((compiled) =>
    touchesCart(
      compiled,
      input.lines.map((l) => l.item),
    ),
  );
  const hashItems = new Map<string, PricingItem>();
  for (const line of drafts) hashItems.set(line.item.variantId, line.item);

  return {
    engineVersion: PRICING_ENGINE_VERSION,
    businessDate: ctx.businessDate,
    lines: pricedLines,
    charges,
    promotions,
    billDiscounts: input.billDiscounts,
    payments: settlement.payments,
    totals: {
      subtotalPaisa,
      lineDiscountPaisa,
      billDiscountPaisa,
      discountPaisa: lineDiscountPaisa + billDiscountPaisa,
      chargesPaisa,
      netPaisa,
      vatPaisa,
      roundingPaisa: settlement.roundingPaisa,
      totalPaisa: settlement.totalPaisa,
      cashTotalPaisa: settlement.cashTotalPaisa,
      paidPaisa: settlement.paidPaisa,
      changePaisa: settlement.changePaisa,
      balanceDuePaisa: settlement.balanceDuePaisa,
      creditPaisa: settlement.creditPaisa,
      pointsRedeemed: settlement.pointsRedeemed,
      pointsRedeemedValuePaisa: settlement.pointsValuePaisa,
    },
    savings: savingsOf(input.lines, pricedLines, drafts),
    vatSummary: vatSummaryOf(pricedLines, charges),
    points: {
      eligiblePaisa,
      earned,
      redeemed: settlement.pointsRedeemed,
      redeemedValuePaisa: settlement.pointsValuePaisa,
    },
    issues,
    rewardHints: dedupeHints(input.hints),
    status: {
      blocked,
      needsApproval,
      fullyPaid,
      canComplete: !blocked && !needsApproval && fullyPaid,
    },
    pricingHash: pricingHash({
      cart,
      items: [...hashItems.values()],
      promotions: considered.map((compiled) => compiled.promotion),
      coupons: ctx.coupons.entered,
      customer: ctx.customer,
      rules,
    }),
  };
}

function spreadPointsPayment(value: number, weights: readonly number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (value <= 0 || total <= 0) return weights.map(() => 0);
  return allocate(paisa(Math.min(value, total)), weights);
}

interface Settlement {
  readonly roundingPaisa: number;
  readonly totalPaisa: number;
  readonly cashTotalPaisa: number;
  readonly paidPaisa: number;
  readonly changePaisa: number;
  readonly balanceDuePaisa: number;
  readonly creditPaisa: number;
  readonly pointsRedeemed: number;
  readonly pointsValuePaisa: number;
  readonly payments: PricedPayment[];
}

/** docs/07 §5: rounding only when cash is paid; only cash may exceed the total; change in cash. */
function settle(input: {
  netPaisa: number;
  payments: readonly CartPayment[];
  rules: PricingRules;
  customer: PricingCustomer | null;
  issues: PricingIssue[];
}): Settlement {
  const { rules, customer, issues } = input;
  const loyalty = rules.loyalty ?? null;
  const step = rules.cashRoundingStepPaisa;
  const hasCash = input.payments.some((payment) => payment.method === "cash");
  const cashRounding = roundCash(paisa(input.netPaisa), step).adjustment;
  const roundingPaisa = hasCash ? cashRounding : 0;
  const totalPaisa = input.netPaisa + roundingPaisa;

  const payments: PricedPayment[] = input.payments.map((payment) =>
    payment.method === "points"
      ? {
          id: payment.id ?? null,
          method: "points",
          amountPaisa: loyalty ? payment.points * loyalty.redeemValuePaisa : 0,
          points: payment.points,
          reference: null,
          cardBin: null,
          cardLast4: null,
        }
      : {
          id: payment.id ?? null,
          method: payment.method,
          amountPaisa: payment.amountPaisa,
          points: null,
          reference: payment.reference ?? null,
          cardBin: payment.cardBin ?? null,
          cardLast4: payment.cardLast4 ?? null,
        },
  );
  const sum = (filter: (payment: PricedPayment) => boolean) =>
    payments.filter(filter).reduce((total, payment) => total + payment.amountPaisa, 0);

  const pointsRedeemed = payments.reduce((total, payment) => total + (payment.points ?? 0), 0);
  const pointsValuePaisa = sum((payment) => payment.method === "points");
  if (pointsRedeemed > 0) {
    if (customer === null)
      issues.push(issue("POINTS_NEED_CUSTOMER", "Points can be redeemed only by a member"));
    else if (loyalty === null)
      issues.push(issue("POINTS_DISABLED", "The loyalty programme is off"));
    else {
      if (pointsRedeemed % loyalty.minRedeemPoints !== 0) {
        issues.push(
          issue("POINTS_MIN_REDEEM", `Redeem points in multiples of ${loyalty.minRedeemPoints}`),
        );
      }
      if (pointsRedeemed > (customer.pointsBalance ?? 0)) {
        issues.push(issue("POINTS_INSUFFICIENT", "The customer does not have that many points"));
      }
      if (pointsValuePaisa > totalPaisa) {
        issues.push(issue("POINTS_EXCEED_TOTAL", "Points cannot pay more than the bill"));
      }
    }
  }

  const creditPaisa = sum((payment) => payment.method === "credit");
  if (creditPaisa > 0) {
    if (customer === null)
      issues.push(issue("CREDIT_NEEDS_CUSTOMER", "Credit sales need the customer"));
    else if (customer.creditAvailablePaisa == null) {
      issues.push(issue("CREDIT_ACCOUNT_INACTIVE", "The customer has no active credit account"));
    } else if (creditPaisa > customer.creditAvailablePaisa) {
      const approved = input.payments.some(
        (payment) => payment.method === "credit" && Boolean(payment.approvalId),
      );
      issues.push(
        issue("CREDIT_LIMIT", "This sale is above the customer's credit limit", { approved }),
      );
    }
  }

  const paidPaisa = sum(() => true);
  const nonCash = sum((payment) => payment.method !== "cash");
  if (nonCash > totalPaisa) {
    issues.push(
      issue("CHANGE_NOT_CASH", "Only cash can be more than the bill; change is given in cash"),
    );
  }
  return {
    roundingPaisa,
    totalPaisa,
    cashTotalPaisa: input.netPaisa + cashRounding,
    paidPaisa,
    changePaisa: Math.max(0, paidPaisa - totalPaisa),
    balanceDuePaisa: Math.max(0, totalPaisa - paidPaisa),
    creditPaisa,
    pointsRedeemed,
    pointsValuePaisa,
    payments,
  };
}

/** PRC-20: quantity per SKU on this bill plus what the customer already bought in the period. */
function checkPurchaseLimits(
  lines: readonly PricedLine[],
  ctx: Prepared,
  issues: PricingIssue[],
): void {
  const quantities = new Map<string, { qty: number; lineId: string }>();
  for (const line of lines) {
    const entry = quantities.get(line.variantId);
    quantities.set(line.variantId, {
      qty: (entry?.qty ?? 0) + line.qtyMilli,
      lineId: entry?.lineId ?? line.lineId,
    });
  }
  for (const [variantId, { qty, lineId }] of quantities) {
    const item = ctx.items.get(variantId);
    const limit = item?.purchaseLimitMilli ?? null;
    if (item === undefined || limit === null) continue;
    const before = ctx.customer?.purchasedMilli?.[variantId] ?? 0;
    if (qty + before > limit) {
      issues.push(
        issue("PURCHASE_LIMIT", `${item.name}: more than the purchase limit per customer`, {
          lineId,
        }),
      );
    }
  }
}

function appliedPromotions(
  lines: readonly PricedLine[],
  drafts: readonly DraftLine[],
  groups: ReturnType<typeof runLinePhase>["groups"],
  billApplied: ReturnType<typeof runBillPromotions>["applied"],
): AppliedPromotion[] {
  const byId = new Map<
    string,
    { compiled: CompiledPromotion; discount: number; applications: number; lineIds: string[] }
  >();
  const entry = (compiled: CompiledPromotion) => {
    const id = compiled.promotion.id;
    const existing = byId.get(id);
    if (existing) return existing;
    const group = groups.find((outcome) => outcome.compiled === compiled);
    const created = {
      compiled,
      discount: 0,
      applications: group?.applications ?? 1,
      lineIds: [] as string[],
    };
    byId.set(id, created);
    return created;
  };
  drafts.forEach((draft, index) => {
    if (!draft.promotion) return;
    const line = lines[index];
    if (!line) return;
    const record = entry(draft.promotion);
    record.discount += line.lineDiscountPaisa;
    record.lineIds.push(line.lineId);
  });
  for (const applied of billApplied) {
    const record = entry(applied.promotion);
    record.discount += applied.amountPaisa;
    applied.shares.forEach((share, index) => {
      const line = lines[index];
      if (share > 0 && line && !record.lineIds.includes(line.lineId))
        record.lineIds.push(line.lineId);
    });
  }
  return [...byId.values()]
    .filter((record) => record.discount > 0)
    .map(({ compiled, discount, applications, lineIds }) => {
      const funding = compiled.promotion.funding ?? null;
      const share = funding && funding.source !== "shop" ? funding.shareBp : 0;
      return {
        promotionId: compiled.promotion.id,
        name: compiled.promotion.name,
        type: compiled.promotion.config.type,
        kind: compiled.kind,
        discountPaisa: discount,
        applications,
        couponCode: compiled.couponCode,
        fundedPaisa: share > 0 ? percentOf(paisa(discount), share) : 0,
        funderId: funding?.funderId ?? null,
        lineIds,
        ...(compiled.promotion.config.type === "buy_x_get_y"
          ? {
              rewardRule: {
                buyQtyMilli: compiled.promotion.config.buyQtyMilli,
                getQtyMilli: compiled.promotion.config.getQtyMilli,
              },
            }
          : {}),
      };
    });
}

/** CFD-07: what the customer saved against the shelf price, by kind. */
function savingsOf(
  workLines: readonly WorkLine[],
  lines: readonly PricedLine[],
  drafts: readonly DraftLine[],
): PricingSavings {
  let quantityPricePaisa = 0;
  let memberPrice = 0;
  let markdownPrice = 0;
  let belowMrpPaisa = 0;
  for (const line of workLines) {
    const source = line.price.priceSource;
    if (
      source === "tier" ||
      source === "group" ||
      source === "price_list" ||
      source === "markdown"
    ) {
      const qty = line.qtyMilli as MilliQty;
      const shelf = lineAmount(paisa(line.price.listUnitPricePaisa), qty);
      const saved = Math.max(0, shelf - line.grossPaisa);
      if (source === "tier") quantityPricePaisa += saved;
      else if (source === "markdown") markdownPrice += saved;
      else memberPrice += saved;
    }
  }
  for (const draft of drafts) {
    const mrp = draft.mrpPaisa;
    if (mrp === null || draft.priceSource === "label" || draft.priceSource === "override") continue;
    const qty = draft.qtyMilli as MilliQty;
    const shelf = Math.min(draft.listUnitPricePaisa, mrp);
    belowMrpPaisa += Math.max(0, lineAmount(paisa(mrp), qty) - lineAmount(paisa(shelf), qty));
  }
  const byKind: Record<DiscountKind, number> = { promotion: 0, member: 0, coupon: 0, manual: 0 };
  for (const line of lines) {
    if (line.lineDiscountKind) byKind[line.lineDiscountKind] += line.lineDiscountPaisa;
  }
  return {
    promotionPaisa: byKind.promotion + markdownPrice,
    memberPaisa: byKind.member + memberPrice,
    couponPaisa: byKind.coupon,
    manualPaisa: byKind.manual,
    quantityPricePaisa,
    totalPaisa:
      markdownPrice +
      byKind.promotion +
      byKind.member +
      memberPrice +
      byKind.coupon +
      byKind.manual +
      quantityPricePaisa,
    belowMrpPaisa,
  };
}

function vatSummaryOf(
  lines: readonly PricedLine[],
  charges: readonly PricedCharge[],
): VatSummaryRow[] {
  const rows = new Map<
    string,
    { vatRateBp: number; vatExempt: boolean; grossPaisa: number; vatPaisa: number }
  >();
  const add = (vatRateBp: number, vatExempt: boolean, gross: number, vat: number) => {
    const key = `${vatRateBp}:${vatExempt}`;
    const row = rows.get(key) ?? { vatRateBp, vatExempt, grossPaisa: 0, vatPaisa: 0 };
    row.grossPaisa += gross;
    row.vatPaisa += vat;
    rows.set(key, row);
  };
  for (const line of lines) add(line.vatRateBp, line.vatExempt, line.netPaisa, line.vatPaisa);
  for (const charge of charges) add(charge.vatRateBp, false, charge.amountPaisa, charge.vatPaisa);
  return [...rows.values()].sort(
    (a, b) => a.vatRateBp - b.vatRateBp || Number(a.vatExempt) - Number(b.vatExempt),
  );
}

function dedupeHints(hints: readonly RewardHint[]): RewardHint[] {
  const seen = new Set<string>();
  return hints.filter((hint) => {
    const key = `${hint.promotionId}:${hint.variantId ?? ""}:${hint.qtyMilli}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
