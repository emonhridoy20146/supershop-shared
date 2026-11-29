/**
 * Effective unit price of a SKU (docs/07 §3.3, PRC-01, 08, 09, 10, 12, CUS-04, B2B-02, CAT-18):
 * branch override, else zone price, else base price; then the lowest of the quantity tier, the
 * customer-group price, the contract price and the batch's markdown price that apply; never
 * above the MRP of the unit sold.
 */
import { issue } from "./issues";
import type {
  CartLine,
  PriceSource,
  PricingCustomer,
  PricingIssue,
  PricingItem,
  QuantityPrice,
} from "./types";

export interface ResolvedPrice {
  readonly listUnitPricePaisa: number;
  readonly unitPricePaisa: number;
  readonly priceSource: PriceSource;
  readonly mrpPaisa: number | null;
  readonly issues: PricingIssue[];
}

/** Shelf price: branch override, else region/zone price, else the variant's base price. */
export function listPrice(item: PricingItem): { pricePaisa: number; source: PriceSource } {
  if (item.branchPricePaisa != null) return { pricePaisa: item.branchPricePaisa, source: "branch" };
  if (item.zonePricePaisa != null) return { pricePaisa: item.zonePricePaisa, source: "zone" };
  return { pricePaisa: item.basePricePaisa, source: "base" };
}

/** The lowest price among the breaks that the quantity reaches, or null. */
export function quantityPrice(
  breaks: readonly QuantityPrice[] | undefined,
  qtyMilli: number,
): number | null {
  let best: number | null = null;
  for (const entry of breaks ?? []) {
    if ((entry.minQtyMilli ?? 0) <= qtyMilli && (best === null || entry.pricePaisa < best)) {
      best = entry.pricePaisa;
    }
  }
  return best;
}

/** The MRP the guard checks: the batch's own MRP when it has one (CAT-18). */
export function applicableMrp(item: PricingItem, batchId: string | null): number | null {
  const batch = batchId === null ? undefined : item.batches?.find((b) => b.batchId === batchId);
  return batch?.mrpPaisa ?? item.mrpPaisa;
}

/**
 * Price of one cart line. `aggregateQtyMilli` is the cart's total quantity of the SKU, so tiers do
 * not depend on whether the cashier scanned items one by one or entered a quantity.
 */
export function resolveUnitPrice(input: {
  readonly item: PricingItem;
  readonly line: Pick<CartLine, "id" | "labelPricePaisa" | "priceOverride">;
  readonly batchId: string | null;
  readonly aggregateQtyMilli: number;
  readonly customer: PricingCustomer | null;
}): ResolvedPrice {
  const { item, line, customer } = input;
  const issues: PricingIssue[] = [];
  const list = listPrice(item);
  const mrp = applicableMrp(item, input.batchId);
  const governmentMax = item.governmentMaxPricePaisa ?? null;

  if (line.priceOverride) {
    const price = line.priceOverride.pricePaisa;
    if (mrp !== null && price > mrp) {
      issues.push(
        issue("PRICE_ABOVE_MRP", `${item.name}: the price typed is above the MRP`, {
          lineId: line.id,
        }),
      );
    }
    if (governmentMax !== null && price > governmentMax) {
      issues.push(
        issue(
          "PRICE_ABOVE_GOVERNMENT_MAX",
          `${item.name}: the price typed is above the government price`,
          {
            lineId: line.id,
          },
        ),
      );
    }
    issues.push(
      issue("PRICE_OVERRIDE", `${item.name}: a changed price needs a manager's approval`, {
        lineId: line.id,
        approved: Boolean(line.priceOverride.approvalId),
      }),
    );
    return {
      listUnitPricePaisa: list.pricePaisa,
      unitPricePaisa: price,
      priceSource: "override",
      mrpPaisa: mrp,
      issues,
    };
  }

  let price = list.pricePaisa;
  let source: PriceSource = list.source;
  // PRC-18: restricted items (infant formula) sell at the shelf price only — no tier, customer,
  // contract or markdown price, which would work as a discount.
  if (line.labelPricePaisa == null && item.discountRestricted !== true) {
    const candidates: [number | null, PriceSource][] = [
      [quantityPrice(item.tiers, input.aggregateQtyMilli), "tier"],
      [
        customer?.priceListId == null
          ? null
          : quantityPrice(
              item.priceListPrices?.filter((p) => p.priceListId === customer.priceListId),
              input.aggregateQtyMilli,
            ),
        "price_list",
      ],
      [
        customer?.groupId == null
          ? null
          : quantityPrice(
              item.groupPrices?.filter((p) => p.groupId === customer.groupId),
              input.aggregateQtyMilli,
            ),
        "group",
      ],
      [
        input.batchId === null
          ? null
          : (item.batches?.find((batch) => batch.batchId === input.batchId)?.markdownPricePaisa ??
            null),
        "markdown",
      ],
    ];
    for (const [candidate, candidateSource] of candidates) {
      if (candidate !== null && candidate < price) {
        price = candidate;
        source = candidateSource;
      }
    }
  } else if (line.labelPricePaisa != null) {
    source = "label";
  }

  if (mrp !== null && price > mrp) {
    issues.push(
      issue(
        "PRICE_CAPPED_AT_MRP",
        `${item.name}: sold at the MRP of the unit (below the shelf price)`,
        {
          lineId: line.id,
        },
      ),
    );
    price = mrp;
    source = "mrp_cap";
  }
  if (governmentMax !== null && price > governmentMax) {
    issues.push(
      issue(
        "PRICE_ABOVE_GOVERNMENT_MAX",
        `${item.name}: the price is above the government-fixed price`,
        {
          lineId: line.id,
        },
      ),
    );
  }
  return {
    listUnitPricePaisa: list.pricePaisa,
    unitPricePaisa: price,
    priceSource: source,
    mrpPaisa: mrp,
    issues,
  };
}
