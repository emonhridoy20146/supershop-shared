# Handoff — pricing engine session (shared)

Session date: 2026-11-29. Repository: `supershop-shared`, branch `main`. Everything below is
pushed; `pnpm check` is green at every commit (280 tests at the end).

## 1. Tasks completed (tick in `docs/PROGRESS.md`)

- **3.1 `[shared]` Pricing engine `priceCart()` + promotion schemas** — done, with unit tests for
  every promotion type, stacking, allocation, VAT, rounding, MRP guard, payments and points, and
  seeded property tests (400 random carts per run; 6,000 explored once while building).
  Commits `ca5544d`, `4841c56`, `212aee3`, `9cc12ef`, `112c7e1`, `7af2651`.
- **3.2 `[shared]` Barcode utilities** — done: scale labels (weight/price, configurable prefix),
  pack barcodes, scan clean-up and lookup keys, scale-label builder, GS1 element strings and
  Digital Link (CAT-24 parsing, ahead of 3.E3), `resolveScan()`. Commit `1a0e3be`.
- **Return/refund and loyalty maths** (part of 3.1/3.10/3.5 needs) — done in `src/pricing/returns.ts`
  and `src/pricing/loyalty.ts` with tests.

Suggested session-log line: _2026-11-29 · 3.1, 3.2 done (shared, pricing session): `priceCart()`
in `src/pricing/`, promotion/coupon/tier/government-price/purchase-limit schemas in
`schemas/promotions.ts`, barcode scale labels + GS1 + `resolveScan()`, loyalty and refund helpers;
280 tests incl. seeded property tests. See `HANDOFF-pricing.md` for the API notes._

## 2. What is where

| File                                                                                   | Contents                                                                                                                                                                       |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/pricing/engine.ts`                                                                | `priceCart(cart, snapshot, rules) → PricingResult`, `PRICING_ENGINE_VERSION`                                                                                                   |
| `src/pricing/types.ts`                                                                 | `PricingCart`, `PricingSnapshot`, `PricingItem`, `PricingPromotion`, `PricingCoupon`, `PricingCustomer`, `PricingRules`, `LoyaltyRule`, result types, `PRICING_ISSUE_CODES`    |
| `src/pricing/issues.ts`                                                                | `PRICING_ISSUE_RULES`: severity (`error` / `approval` / `warning`) and the `BUSINESS_RULES` name of each issue                                                                 |
| `src/pricing/unit-price.ts`                                                            | `listPrice()` (shelf price, for price check POS-14 and price lists PRC-11), `resolveUnitPrice()`, `quantityPrice()`, `applicableMrp()`                                         |
| `src/pricing/line-phase.ts`, `group.ts`, `bill-phase.ts`, `matching.ts`, `schedule.ts` | the engine's steps (internal except `isPromotionLive`, `isScheduleOpen`, `dhakaClock`)                                                                                         |
| `src/pricing/hash.ts`, `hash-input.ts`                                                 | pure SHA-256, `canonicalJson()`, `pricingHash()`                                                                                                                               |
| `src/pricing/loyalty.ts`                                                               | `pointsEarned`, `pointsValuePaisa`, `maxRedeemablePoints`, `redemptionProblems`, `pointsToReverse`, `pointsToRestore`, `addMonthsToDate`, `pointsExpiryDate`, `expiringPoints` |
| `src/pricing/returns.ts`                                                               | `refundForReturn`, `returnableMilli`, `proRata`, `planRefund`, `returnWindowStatus`, `voidRule`                                                                                |
| `src/pricing/constants.ts`                                                             | `PAYMENT_METHODS` (+ labels, `MFS_PAYMENT_METHODS`), `SALE_CHANNELS`                                                                                                           |
| `src/schemas/promotions.ts`                                                            | promotion create/update/end/list + DTO, configs per type, coupons, price tiers, government prices, purchase limits, `promotionStatus()`, `normalizeCouponCode()`               |
| `src/barcode.ts`                                                                       | + `normalizeScannedCode`, `barcodeLookupKeys`, `packScanQtyMilli`, `parseScaleBarcode`, `scaleFormatOf`, `qtyFromLabelPrice`, `scaleBarcode`, `scaleCodeOf`                    |
| `src/gs1.ts`, `src/scan.ts`                                                            | GS1 parsing; `resolveScan(raw, lookup, { scaleFormats, times })`                                                                                                               |
| `src/settings.ts`                                                                      | + `pos.scaleBarcodePrefix` (default `"2"`), `pos.scaleBarcodeValue` (`weight` / `price`)                                                                                       |
| `src/rules.ts`                                                                         | + `POINTS_EXCEED_TOTAL`, `DISCOUNT_EXCEEDS_AMOUNT`, `PROMOTION_RESTRICTED_ITEM`, `PURCHASE_LIMIT`, `COUPON_INVALID`, `COUPON_MIN_BILL`, `COUPON_USED_UP`                       |

No existing export was renamed or removed. Consumers must run `pnpm sync:shared` (new files).

## 3. Notes for the API, POS and desktop sessions

**How to call it.** The API (3.9) builds a snapshot from the database for the cart's variants,
the promotions that are active for the branch, the entered coupons and the customer; calls
`priceCart` with the sale's own `soldAt` as `cart.at`; compares `totals` (and `pricingHash`) with
what the client sent; rejects on mismatch (online) or flags (offline). `status.canComplete` must be
true for an online sale; `issues` with `severity: "approval"` and `approved: true` must have their
`overrides` row verified by the API (the engine only sees that an `approvalId` is present).

**The snapshot builder must resolve**, so the engine stays free of database logic:

- `categoryIds`: the SKU's category **and every ancestor**.
- `promotionExcluded` (item flag or any category flag, PRC-17), `discountRestricted` (infant
  formula restricted-category flag, CAT-20/PRC-18), `pointsExcluded` (loyalty-excluded categories).
- `status` (stricter of product and variant), `saleBlockedReason` (CAT-21 tobacco near schools).
- Prices: `basePricePaisa`, `zonePricePaisa` (PRC-12), `branchPricePaisa`, `mrpPaisa`,
  `governmentMaxPricePaisa` (PRC-10, in force on the business date), `tiers` (PRC-08),
  `groupPrices`, `priceListPrices` (B2B-02), `batches[].mrpPaisa` / `.markdownPricePaisa` (PRC-09).
- Promotions: parse `config` with `promotionConfigSchema` and `tender` with
  `promotionTenderSchema` (they carry branded `Paisa` types and defaults);
  `remainingBudgetPaisa` = min(campaign budget − used, per-customer budget − used by this
  customer); `remainingUses` likewise for `maxUses` / `maxUsesPerCustomer`.
- Coupons: `remainingUses`, `remainingUsesForCustomer`, `requiresCustomer`, `customerId`.
- Customer: `groupId`, `groupDiscountBp` (`customer_groups.discount_bp`), `tierId`,
  `earnMultiplierBp`, `priceListId`, `pointsBalance`, `creditAvailablePaisa` (limit − balance −
  holds of open bills, CRD-15; desktop: min(that, offline cap)), `purchasedMilli` per variant in
  each limit's period (PRC-20).
- Rules: `vatRegistered`, `sales.cashRoundingStepPaisa`, the acting user's discount limits, the
  loyalty rule (CUS-03 settings do not exist yet — see questions).

**Schema/migration needs for 3.3 (from the engine's output):**

- `sale_items`: add `bill_discount_paisa` and `net_paisa` (the base for VAT and refunds; docs/07
  §4.3 requires every line to carry its true net), `points_eligible_paisa` (for exact points
  reversal on returns), `is_reward` and `source_line_id` (free/part-price reward lines and
  auto-added gifts, CFD-10), `price_source`, `list_unit_price_paisa`, `discount_kind`. Invariant
  3 of `03-database.md` §3 then reads `total = Σ net + charges + rounding`.
- `sale_charges` (or charge lines) for the delivery charge (VAT-22, phase 5).
- `promotions.type` gains `mix_and_match`; `promotions` needs `schedule jsonb`, `channels`,
  `applies_to_all`, `member_only`, `customer_group_ids`, `tier_ids`, `coupon_only`, `tender jsonb`,
  limits (`max_discount_per_bill_paisa`, `campaign_budget_paisa`, `per_customer_budget_paisa`,
  `max_uses`, `max_uses_per_customer`), funding (`funding_source`, `funder_id`,
  `funder_share_bp`), `description`; `promotion_targets` needs an `is_exclusion` flag.
- `coupons` needs `valid_from`, `valid_to`, `customer_id`, `is_active`.
- `stock_batches` (or a markdown table) needs `markdown_price_paisa` (PRC-09, phase 4).
- `purchase_limits` per variant (`limit_milli`, `period`), `government_prices` (exists in 03).
- Per-role discount limits (`max_line_discount_bp`, `max_bill_discount_bp`, optional paisa caps).
- `sale_payments.method` gains `bangla_qr`, `gift_card`, `bank_points` (from `PAYMENT_METHODS`).
- Promotion CRUD (3.4) must refuse targets that resolve to infant-formula items (PRC-18) and
  coupons for promotions that are not `couponOnly`; use `promotionDefinitionIssues()` on the
  merged result of a PATCH.

## 4. Decisions (ready to paste into `DECISIONS.md`; numbers to be assigned)

**· The pricing engine's contract (task 3.1)** (2026-11)
`priceCart(cart, snapshot, rules)` is pure and deterministic: the cart is what the client did,
the snapshot what the data source knows, the rules the settings. Malformed data (non-integer
money, duplicate SKUs, a customer that does not match) throws `RangeError`; business problems are
`issues` with a severity — `error` blocks, `approval` needs a manager PIN (`approvalId` on the
cart), `warning` only informs — and the `BUSINESS_RULES` name the API reports. The result never
depends on the order of promotions or items in the snapshot. `pricing_hash` is SHA-256 (pure
implementation, identical on every runtime) of the canonical JSON of every input that can change
an amount: the cart (without free text, approvals and payment references), the snapshot rows of
the SKUs on the bill, the promotions that are live for this cart and touch its items (all bill
promotions), the entered coupons, the customer's pricing fields and the rounding, VAT and loyalty
rules. Balances (points, credit, purchase limits) are left out because they change issues, not
amounts. The API prices a sale at its `soldAt`.

**· Effective unit price** (2026-11)
Shelf price = branch override, else zone price (PRC-12), else base price. The price charged is
the lowest of the shelf price, the quantity tier, the customer-group price, the contract price and
the batch's markdown price that apply — a tier or customer price never raises a price. Tiers and
quantity breaks look at the SKU's total quantity on the bill, so scanning items one by one or
typing a quantity gives the same price. A catalog price above the MRP of the batch sold (CAT-18)
is lowered to that MRP with a warning, so the queue keeps moving and the shop stays within the
law; a price typed at the POS above the MRP is an error. A price above the government-fixed
price (PRC-10) is always an error (hard block). A typed price always needs approval and takes no
automatic promotion. A price-embedded scale label charges exactly the printed amount (never more
than MRP × weight).

**· One promotion per line and how it is chosen (PRC-05, docs/07 §4.2)** (2026-11)
Each output line carries at most one promotion. Single-line promotions (percent, amount per unit,
special price) and the customer-group discount compete per line: largest saving, then higher
`priority`, then the earliest `endsAt` (open-ended last), then id; a promotion beats the group
discount on a tie. Group promotions (buy X get Y, N for a price, mix and match, bundle) are taken
greedily by how much they add over the lines' own best single-line promotion and only when they
add something; their lines then take nothing else. Within a group promotion the most expensive
units make up the sets, bundles and "buy" part (largest saving for the customer) and the cheapest
units are the free or reduced reward (usual retail rule). Reward units become their own line at
100% (or the reward percentage) off, so stock is deducted and the receipt shows the free item;
a missing reward is added automatically only when the promotion names the variant, otherwise the
POS gets a hint; a declined reward is not added. A per-bill maximum or a remaining budget scales a
promotion's discounts down; lines do not switch to another promotion because of it.

**· Customer-group discount** (2026-11)
`customer_groups.discount_bp` is a member discount that competes with line promotions (it does not
stack on them, the safer reading) and is not given on lines already priced at a group or contract
price.

**· Manual discounts (PRC-06)** (2026-11)
A manual line discount replaces any promotion on that line (the line takes no automatic promotion
or member discount); it is compared with the cashier's limit as a share of the line's gross and,
if set, an absolute amount. The manual bill discount comes last, on what bill promotions left,
compared with that amount. A manual discount larger than what it discounts is refused (error), not
trimmed.

**· Bill discounts, coupons and tender offers (docs/07 §4.3, PRC-07, PRC-14)** (2026-11)
Bill promotions apply after line promotions: the best non-stackable one, then every stackable one
by priority, each on what the previous left; thresholds look at the eligible line totals before
any bill discount; excluded and restricted items neither count nor receive a share. Every bill
discount is spread with `allocate()` by what is left of each line. A free gift is always a new
line. A coupon unlocks its coupon-only promotion; its minimum bill is the line totals before bill
discounts plus the coupon's own line discount; one coupon per promotion. Any coupon problem
(unknown, inactive, outside its dates, used up, needs or belongs to another customer, minimum not
reached, gives nothing) is an error, so a coupon the customer was promised is never dropped
silently — the cashier removes it. A tender offer applies when the cart holds a matching payment
(method, card BIN prefix, campaign code, minimum amount); the cashier picks the method before
entering the amount (POS-34 two-step card flow).

**· Restricted items (PRC-18) — strictest reading** (2026-11)
Infant-formula items take no promotion, coupon, free item, gift, member discount, manual line
discount, bill-discount share, quantity tier, customer or contract price, or markdown price. A
manual discount on them is an error. A promotion with per-customer limits or group/tier scope must
be member-only (it cannot be enforced for walk-in customers).

**· VAT, charges, rounding and payments (docs/07 §3, §5)** (2026-11)
Line VAT is extracted from the line's net after its bill-discount share; 0 when the business is not
VAT-registered or the item is exempt (VAT-17, reported apart from 0%). Charges such as home
delivery (VAT-22) are their own VAT lines, never discounted and earning no points. Cash rounding
applies only when a cash payment is present; `cashTotalPaisa` shows the cash total before a
method is chosen. Non-cash payments together may not exceed the total; change is cash. Points are
a payment worth `points × redeem value`, in multiples of the minimum, within the balance, never
above the total.

**· Loyalty maths (docs/07 §9.5, §11)** (2026-11)
Points are earned on the net of non-excluded lines after the points-paid part is spread over all
lines by net; the tier multiplier (MKT-01) is applied after flooring to whole units and rounded
down. On a return, points taken back = earned − what the kept eligible amount would earn − already
taken back (cumulative, so partial returns never exceed one full return); redeemed points come back
in proportion to the refunded amount, rounded down until the whole sale is returned. A lot's points
cannot be used on or after `earned date + expiry months` (end-of-month clamp); the nightly job
expires what is left of due lots after use is taken from the oldest lots first.

**· Refunds (docs/07 §8.6, §9)** (2026-11)
A refund is the line's net × returned quantity ÷ sold quantity, computed on the cumulative returned
quantity, so partial returns add up exactly to the line's net. Redeemed points are restored first;
on a sale with a credit part the refund then reduces the customer's outstanding balance (up to that
balance); the rest goes back by the original methods in proportion to what each can still take
(cash net of change): cash as cash, store credit and gift cards as store credit, MFS, card, bank
and Bangla QR as cash by default or store credit. The cash part is rounded to the cash step per
return.

**· Purchase limits during shortages (PRC-20)** (2026-11)
A limit is per SKU and period (bill, day, week, month); the bill's quantity, free units included,
plus what the identified customer bought in the period may not exceed it. A walk-in customer is
limited per bill.

**· Scale labels and scanning (CAT-06, docs/07 §2.4)** (2026-11)
Digits are counted from 0: digits 0–1 hold the prefix (one or two configured digits; with one digit
the next is free for a scale department or flag), 2–6 the scale code, 7–11 grams or paisa,
12 the check digit. Settings `pos.scaleBarcodePrefix` (default `2`) and `pos.scaleBarcodeValue`
(`weight`, default, or `price`) per branch. A price label's quantity is price ÷ unit price in
milli-units, half-up, and the line charges the printed price. A registered barcode always wins
over the scale reading. GS1 data (CAT-24) is read from DataMatrix/QR/GS1-128 element strings and
Digital Link URLs; a plain numeric scan is taken as GS1 only when it starts with AI 00, 01 or 02;
`YYMMDD` dates are 20YY and day 00 is the last day of the month.

**· Payment methods (POS-05, POS-23, POS-25, PRC-16)** (2026-11)
`PAYMENT_METHODS` = cash, bKash, Nagad, Rocket, card, Bangla QR, bank, credit, points, store
credit (wallet), gift card, bank reward points. Values are stored; add, never rename.

## 5. Questions for the owner

1. **MRP below the shelf price on an older batch (CAT-18):** the engine sells at the batch MRP and
   warns, instead of blocking the sale. Confirm, or say the sale must stop until the price is fixed.
2. **Customer-group discount (`discount_bp`) and promotions:** the better of the two applies, not
   both. Confirm, or say group members get their discount on top of promotions.
3. **Infant formula (PRC-18):** besides promotions, the engine also refuses manual discounts and
   ignores quantity tiers, group/contract prices and markdowns on these items. Confirm, or name
   what may still apply (e.g. hospital contract prices).
4. **Discount limits per role (PRC-06):** what share of a line and of a bill may a cashier,
   supervisor and manager give without a PIN? (Suggested: cashier 5% / 2%, supervisor 10% / 5%,
   manager 20% / 10%.)
5. **Loyalty settings (CUS-03):** earn unit (e.g. 1 point per ৳100), point value (e.g. ৳1), minimum
   redemption (e.g. 10 points) and expiry months (e.g. 12).
6. **Refund of MFS/card payments:** cash by default (manual reversal outside the system, docs/07
   §9.4), or store credit by default?
7. **Returning the paid items of a buy-X-get-Y deal while keeping the free one:** today the refund
   is each line's own net (the free line's net is 0), so the customer gets the full price back and
   keeps the free item. Confirm, or say the free item must come back first / its value be deducted.

## 6. Known limits and follow-ups

- Group promotions are chosen greedily (optimal assignment is a hard search problem); the choice
  is deterministic and only taken when it beats the lines' own best promotion.
- Small change credited to points or wallet (POS-27, phase 7) is not in the engine yet: change is
  always cash.
- Funding (PRC-19) is reported per applied promotion as `fundedPaisa`; accruals and claims are
  the API's (phase 7).
