/**
 * Stock costing (docs/07-business-rules.md §7): weighted-average cost per variant per branch,
 * FEFO batch selection, and the value splits used by receipts and repacking. Pure functions;
 * the API's stock ledger service is their only caller that writes.
 *
 * Unit costs are integer paisa per whole unit (1 pc, 1 kg, 1 L = 1000 milli-units); values are
 * integer paisa. Every division rounds half-up through `divRoundHalfUp`.
 */
import {
  allocate,
  divRoundHalfUp,
  lineAmount,
  MILLI,
  paisa,
  type MilliQty,
  type Paisa,
} from "./money";

/** Value of a (signed) quantity at a unit cost. */
export function stockValue(qty: MilliQty | number, unitCost: Paisa | number): Paisa {
  return lineAmount(paisa(unitCost), qty as MilliQty);
}

/** Cost per whole unit of `value` spread over `qty` (> 0). */
export function unitCostOf(value: Paisa | number, qty: MilliQty | number): Paisa {
  if (!Number.isSafeInteger(qty) || qty <= 0) throw new RangeError("quantity must be positive");
  return paisa(Number(divRoundHalfUp(BigInt(value) * BigInt(MILLI), BigInt(qty))));
}

export interface ReceiptCostInput {
  /** Stock on hand before the receipt, across every location and batch of the branch. */
  readonly onHandMilli: number;
  readonly avgCostPaisa: number;
  /** Units received, free units included. */
  readonly receivedMilli: number;
  /** What the received units cost in total (free units add nothing). */
  readonly receivedValuePaisa: number;
}

/**
 * `new_avg = (on_hand × old_avg + received value) ÷ (on_hand + received)`; when nothing (or less
 * than nothing) is on hand, the receipt's own unit cost (docs/07 §7.2).
 */
export function weightedAverageCost(input: ReceiptCostInput): Paisa {
  const { onHandMilli, avgCostPaisa, receivedMilli, receivedValuePaisa } = input;
  if (!Number.isSafeInteger(receivedMilli) || receivedMilli <= 0) {
    throw new RangeError("received quantity must be positive");
  }
  if (receivedValuePaisa < 0) throw new RangeError("received value cannot be negative");
  if (!Number.isSafeInteger(avgCostPaisa) || avgCostPaisa < 0) {
    throw new RangeError("the average cost cannot be negative");
  }
  if (onHandMilli <= 0) return unitCostOf(receivedValuePaisa, receivedMilli);
  const numerator =
    BigInt(onHandMilli) * BigInt(avgCostPaisa) + BigInt(receivedValuePaisa) * BigInt(MILLI);
  return paisa(Number(divRoundHalfUp(numerator, BigInt(onHandMilli + receivedMilli))));
}

/** Change from `oldCost` to `newCost` in basis points of the old cost (null without an old cost). */
export function costChangeBp(oldCost: number | null, newCost: number): number | null {
  if (oldCost === null || oldCost <= 0) return null;
  return Number(divRoundHalfUp(BigInt(newCost - oldCost) * 10_000n, BigInt(oldCost)));
}

// ---------------------------------------------------------------------------------------------
// FEFO (docs/07 §7.4)

export interface BatchStock {
  readonly batchId: string;
  /** `YYYY-MM-DD`, or null for a batch without expiry. */
  readonly expiryDate: string | null;
  /** ISO instant; breaks ties between batches with the same expiry. */
  readonly receivedAt: string;
  readonly qtyMilli: number;
}

export interface FefoAllocation {
  readonly batchId: string;
  readonly qtyMilli: MilliQty;
}

/** A batch is expired once its expiry date has passed (it may still be sold on that day). */
export function isExpired(expiryDate: string | null, today: string): boolean {
  return expiryDate !== null && expiryDate < today;
}

function fefoOrder(a: BatchStock, b: BatchStock): number {
  if (a.expiryDate !== b.expiryDate) {
    if (a.expiryDate === null) return 1;
    if (b.expiryDate === null) return -1;
    return a.expiryDate < b.expiryDate ? -1 : 1;
  }
  // Compared as instants: ISO strings with different offsets do not sort as text.
  const receivedA = Date.parse(a.receivedAt);
  const receivedB = Date.parse(b.receivedAt);
  if (receivedA !== receivedB) return receivedA < receivedB ? -1 : 1;
  return a.batchId < b.batchId ? -1 : a.batchId > b.batchId ? 1 : 0;
}

/**
 * Takes `qtyMilli` from the batches in first-expiry-first-out order. Expired batches are skipped
 * unless `allowExpired` (returns to the supplier, destruction, expiry write-offs). `shortMilli`
 * is what the batches could not cover.
 */
export function allocateFefo(
  batches: readonly BatchStock[],
  qtyMilli: number,
  options: { readonly today: string; readonly allowExpired?: boolean },
): { allocations: FefoAllocation[]; shortMilli: MilliQty } {
  if (!Number.isSafeInteger(qtyMilli) || qtyMilli <= 0) {
    throw new RangeError("quantity must be positive");
  }
  const usable = batches
    .filter((batch) => batch.qtyMilli > 0)
    .filter((batch) => options.allowExpired === true || !isExpired(batch.expiryDate, options.today))
    .sort(fefoOrder);
  const allocations: FefoAllocation[] = [];
  let remaining = qtyMilli;
  for (const batch of usable) {
    if (remaining === 0) break;
    const take = Math.min(remaining, batch.qtyMilli);
    allocations.push({ batchId: batch.batchId, qtyMilli: take as MilliQty });
    remaining -= take;
  }
  return { allocations, shortMilli: remaining as MilliQty };
}

// ---------------------------------------------------------------------------------------------
// Value splits

/**
 * Spreads a document-level amount (an invoice discount or charge) over its lines in proportion to
 * their values; lines without value share it by quantity. The parts always sum to the amount.
 */
export function spreadOverLines(
  amount: Paisa | number,
  lines: readonly { readonly valuePaisa: number; readonly qtyMilli: number }[],
): Paisa[] {
  if (lines.length === 0) return [];
  if (lines.some((line) => line.valuePaisa < 0 || line.qtyMilli < 0)) {
    throw new RangeError("a line value or quantity cannot be negative");
  }
  if (amount === 0) return lines.map(() => paisa(0));
  const byValue = lines.map((line) => line.valuePaisa);
  const weights = byValue.some((value) => value > 0) ? byValue : lines.map((line) => line.qtyMilli);
  return allocate(paisa(amount), weights);
}

export interface RepackOutputInput {
  /** Units produced (milli of the output SKU). */
  readonly qtyMilli: number;
  /** Input consumed per whole output unit (milli of the input SKU), e.g. 1000 for 1 kg packs. */
  readonly contentMilli: number;
}

/**
 * CAT-10: what each output line consumed, the wastage, and the input value carried by each output.
 * The whole input value moves to the outputs (normal process loss is part of their cost).
 */
export function repackSplit(input: {
  readonly inputQtyMilli: number;
  readonly inputValuePaisa: number;
  readonly outputs: readonly RepackOutputInput[];
}): { consumedMilli: MilliQty[]; wastageMilli: MilliQty; values: Paisa[] } {
  if (input.outputs.length === 0) throw new RangeError("a repack needs at least one output");
  // Exact use per line in milli-milli units; the total is rounded once and shared out by largest
  // remainder, so two lines never need more than the same quantity entered as one line.
  const exact = input.outputs.map((output) => {
    if (output.qtyMilli <= 0 || output.contentMilli <= 0) {
      throw new RangeError("output quantity and content must be positive");
    }
    return BigInt(output.qtyMilli) * BigInt(output.contentMilli);
  });
  const unit = BigInt(MILLI);
  const total = Number(
    divRoundHalfUp(
      exact.reduce((sum, value) => sum + value, 0n),
      unit,
    ),
  );
  const consumed = exact.map((value) => Number(value / unit));
  let remainder = total - consumed.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value % unit }))
    .sort((a, b) =>
      a.fraction === b.fraction ? a.index - b.index : a.fraction > b.fraction ? -1 : 1,
    );
  for (const { index } of order) {
    if (remainder <= 0) break;
    consumed[index] = (consumed[index] ?? 0) + 1;
    remainder -= 1;
  }
  if (consumed.some((value) => value === 0)) {
    throw new RangeError("an output is too small to use any of the input");
  }
  const wastage = input.inputQtyMilli - total;
  if (wastage < 0) throw new RangeError("the outputs need more than the input quantity");
  return {
    consumedMilli: consumed as MilliQty[],
    wastageMilli: wastage as MilliQty,
    values: allocate(paisa(input.inputValuePaisa), consumed),
  };
}

// ---------------------------------------------------------------------------------------------
// Order quantities (PUR-10)

export interface OrderTerms {
  /** The supplier's minimum order, in base milli-units. */
  readonly minOrderMilli: number | null;
  /** The supplier's pack (carton of 12 = 12000); orders come in whole packs. */
  readonly packMilli: number | null;
}

/**
 * The smallest quantity at or above `qtyMilli` that the supplier accepts: whole packs, and at
 * least the minimum order (itself raised to whole packs). Order proposals use it; purchase
 * orders show it as the suggestion when a line breaks the terms.
 */
export function roundOrderQty(qtyMilli: number, terms: OrderTerms): MilliQty {
  if (!Number.isSafeInteger(qtyMilli) || qtyMilli <= 0) {
    throw new RangeError("quantity must be positive");
  }
  const pack = terms.packMilli !== null && terms.packMilli > 0 ? terms.packMilli : null;
  const upToPack = (value: number) => (pack === null ? value : Math.ceil(value / pack) * pack);
  const minimum = terms.minOrderMilli !== null ? upToPack(terms.minOrderMilli) : 0;
  return Math.max(upToPack(qtyMilli), minimum) as MilliQty;
}

// ---------------------------------------------------------------------------------------------
// Packs (CAT-05): a pack holds `factorMilli` base milli-units (carton of 12 pc = 12 000).

/** A number of packs (in milli-packs: 2 cartons = 2000) as base milli-units, rounded half-up. */
export function packsToBase(packs: MilliQty | number, factorMilli: number): MilliQty {
  if (!Number.isSafeInteger(factorMilli) || factorMilli <= 0) {
    throw new RangeError("pack factor must be positive");
  }
  return Number(divRoundHalfUp(BigInt(packs) * BigInt(factorMilli), BigInt(MILLI))) as MilliQty;
}

/** Base milli-units as a whole number of packs (in milli-packs), or null when it is not whole. */
export function wholePacksOf(qtyMilli: MilliQty | number, factorMilli: number): MilliQty | null {
  if (!Number.isSafeInteger(factorMilli) || factorMilli <= 0) return null;
  if (qtyMilli % factorMilli !== 0) return null;
  return ((qtyMilli / factorMilli) * MILLI) as MilliQty;
}
