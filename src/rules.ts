/**
 * Business-rule names sent as `details.rule` with `422 BUSINESS_RULE` (and with `403` when a
 * rule, not a permission, blocks access). Clients switch on these, so add names; never rename
 * one. Sources: docs/07-business-rules.md and docs/06-security.md.
 */
export const BUSINESS_RULES = {
  // Access and organisation (phase 1)
  /** The account must change its password before doing anything else. */
  PASSWORD_CHANGE_REQUIRED: "PASSWORD_CHANGE_REQUIRED",
  /** The password breaks a policy that depends on the account (contains the name, reused …). */
  PASSWORD_POLICY: "PASSWORD_POLICY",
  /** The current password given for a change is wrong. */
  CURRENT_PASSWORD_INVALID: "CURRENT_PASSWORD_INVALID",
  /** The PIN is too easy to guess (repeated or sequential digits). */
  PIN_POLICY: "PIN_POLICY",
  /** The last active owner cannot be deactivated or lose the owner role. */
  LAST_OWNER: "LAST_OWNER",
  /** Users cannot deactivate themselves or change their own roles and branches. */
  SELF_CHANGE: "SELF_CHANGE",
  /** A role or permission cannot be granted by someone who does not hold it. */
  PRIVILEGE_ESCALATION: "PRIVILEGE_ESCALATION",
  /** The owner role is fixed. */
  ROLE_LOCKED: "ROLE_LOCKED",
  /** An archived role cannot be assigned; a role in use cannot be archived. */
  ROLE_INACTIVE: "ROLE_INACTIVE",
  ROLE_IN_USE: "ROLE_IN_USE",
  /** The user or the branch they act in is not allowed for this action. */
  BRANCH_INACTIVE: "BRANCH_INACTIVE",
  TERMINAL_INACTIVE: "TERMINAL_INACTIVE",
  /** The last active branch cannot be deactivated. */
  LAST_BRANCH: "LAST_BRANCH",
  /** The setting cannot be overridden per branch. */
  SETTING_NOT_BRANCH_SCOPED: "SETTING_NOT_BRANCH_SCOPED",
  /** A user must keep at least one branch unless they are an owner. */
  BRANCH_REQUIRED: "BRANCH_REQUIRED",
  /** Number series only move forward; numbers are never reused. */
  NUMBER_SERIES_BACKWARDS: "NUMBER_SERIES_BACKWARDS",
  /** A file is not of an allowed type or is too large for its purpose. */
  FILE_REJECTED: "FILE_REJECTED",
  /** Regions nest at most `MAX_REGION_DEPTH` levels deep. */
  REGION_DEPTH: "REGION_DEPTH",
  /** A region cannot be moved below itself or one of its own sub-regions. */
  REGION_CYCLE: "REGION_CYCLE",
  /** A region with active branches or active sub-regions cannot be deactivated. */
  REGION_IN_USE: "REGION_IN_USE",
  /** A deactivated region cannot take branches or sub-regions. */
  REGION_INACTIVE: "REGION_INACTIVE",

  // Documents and periods
  /** No document on or before the period lock date may be created, voided or reversed. */
  PERIOD_LOCKED: "PERIOD_LOCKED",
  /** Posted documents are immutable; correct them with a reversing document. */
  DOCUMENT_POSTED: "DOCUMENT_POSTED",
  /** The creator of a document cannot approve it. */
  SELF_APPROVAL: "SELF_APPROVAL",
  /** The action needs an approval (manager PIN or approval request) first. */
  APPROVAL_REQUIRED: "APPROVAL_REQUIRED",
  /** The approver's PIN is wrong, or they cannot approve this here. */
  OVERRIDE_REFUSED: "OVERRIDE_REFUSED",
  /** The approval was used already, has lapsed, or was given for something else. */
  OVERRIDE_INVALID: "OVERRIDE_INVALID",

  // Prices, stock and selling (phases 2–3)
  PRICE_ABOVE_MRP: "PRICE_ABOVE_MRP",
  /**
   * VAT-13 (D-159, Q-VAT13): the selling price, excluding VAT, would be below the Mushak-4.3
   * declared price in force; file a new declaration first.
   */
  PRICE_BELOW_DECLARED: "PRICE_BELOW_DECLARED",
  /** A region is already in another price group (PRC-12). */
  PRICE_GROUP_REGION_TAKEN: "PRICE_GROUP_REGION_TAKEN",
  /** A deactivated price group takes no prices and no regions. */
  PRICE_GROUP_INACTIVE: "PRICE_GROUP_INACTIVE",
  PRICE_ABOVE_GOVERNMENT_MAX: "PRICE_ABOVE_GOVERNMENT_MAX",
  BATCH_EXPIRED: "BATCH_EXPIRED",
  /** SVC-05 (D-182): the stock is under an open product recall and may not be sold or moved out. */
  BATCH_RECALLED: "BATCH_RECALLED",
  /** OPS-05: the feature is switched off for this branch (feature flag). */
  FEATURE_DISABLED: "FEATURE_DISABLED",
  /** OPS-08: nothing can be changed while viewing the system as another user. */
  IMPERSONATION_READ_ONLY: "IMPERSONATION_READ_ONLY",
  /** CAT-17 (D-186): a slot lies outside the fixture's bays or shelves. */
  PLANOGRAM_SLOT_OUTSIDE: "PLANOGRAM_SLOT_OUTSIDE",
  /** CAT-17 (D-186): goods sold by weight or volume need their shelf capacity entered. */
  PLANOGRAM_CAPACITY_REQUIRED: "PLANOGRAM_CAPACITY_REQUIRED",
  /** INT-06 (D-186): the branch has no shelf label feed (`display.eslEnabled` is off). */
  ESL_DISABLED: "ESL_DISABLED",
  /** INT-12 (D-217): the scale is inactive, unverified, or has more PLUs than it holds. */
  LABEL_SCALE_BLOCKED: "LABEL_SCALE_BLOCKED",
  /** INT-17 (D-218): shelf cameras run only in the pilot store, and only while active. */
  SHELF_CAMERA_NOT_PILOT: "SHELF_CAMERA_NOT_PILOT",
  SHELF_CAMERA_INACTIVE: "SHELF_CAMERA_INACTIVE",
  /** INT-17: the finding is already fixed, cleared or dismissed. */
  SHELF_FINDING_CLOSED: "SHELF_FINDING_CLOSED",
  /** FRN-01 (D-220): a branch has one investor agreement at a time, for an active investor. */
  INVESTOR_STORE_OVERLAP: "INVESTOR_STORE_OVERLAP",
  INVESTOR_INACTIVE: "INVESTOR_INACTIVE",
  /** FRN-04 (D-220): a charge falls inside its agreement's dates; a settled charge stays. */
  INVESTOR_CHARGE_OUTSIDE_AGREEMENT: "INVESTOR_CHARGE_OUTSIDE_AGREEMENT",
  INVESTOR_CHARGE_SETTLED: "INVESTOR_CHARGE_SETTLED",
  /** FRN-03 (D-221): settlements run in order over past days, one open at a time. */
  INVESTOR_SETTLEMENT_ORDER: "INVESTOR_SETTLEMENT_ORDER",
  INVESTOR_SETTLEMENT_STATE: "INVESTOR_SETTLEMENT_STATE",
  /** SVC-06 (D-219): an online complaint cannot be resolved before the customer has a reply. */
  TICKET_REPLY_REQUIRED: "TICKET_REPLY_REQUIRED",
  /** SVC-08 (D-219): a recall closes only once the authority and public notices are recorded. */
  RECALL_NOTICES_MISSING: "RECALL_NOTICES_MISSING",
  /** SVC-07 (D-219): the consumer case is already decided, or not yet decided for a payment. */
  CONSUMER_CASE_CLOSED: "CONSUMER_CASE_CLOSED",
  CONSUMER_CASE_NOT_DECIDED: "CONSUMER_CASE_NOT_DECIDED",
  /** AUTH-16 (D-188): the person who made a change cannot approve it. */
  MAKER_CHECKER: "MAKER_CHECKER",
  /** AUTH-16 (D-189): a VAT-rate change goes through a jointly approved request. */
  VAT_RATE_APPROVAL: "VAT_RATE_APPROVAL",
  /** AUTH-16 (D-189): the two approvals of a VAT-rate change come from two different people. */
  JOINT_APPROVAL: "JOINT_APPROVAL",
  /** VAT-18 (D-187): the signed result is for a different document than the receipt holds. */
  FISCAL_PAYLOAD_MISMATCH: "FISCAL_PAYLOAD_MISMATCH",
  /** VAT-18 (D-187): the PKI key cannot sign (unreadable, encrypted or not a private key). */
  FISCAL_KEY_INVALID: "FISCAL_KEY_INVALID",
  /** VAT-18 (D-187): the simulator cannot be used in production. */
  FISCAL_SIMULATOR_FORBIDDEN: "FISCAL_SIMULATOR_FORBIDDEN",
  /** SVC-03 (D-182): a goodwill wallet credit above `sales.ticketGoodwillLimitPaisa` needs `wallet.adjust`. */
  GOODWILL_LIMIT: "GOODWILL_LIMIT",
  PRODUCT_BLOCKED: "PRODUCT_BLOCKED",
  PRODUCT_DISCONTINUED: "PRODUCT_DISCONTINUED",
  /** A legally restricted product class blocks the action (CAT-20, e.g. banned packaging, CAT-22). */
  PRODUCT_RESTRICTED: "PRODUCT_RESTRICTED",
  QTY_NOT_WHOLE: "QTY_NOT_WHOLE",
  NEGATIVE_STOCK: "NEGATIVE_STOCK",
  PRICING_MISMATCH: "PRICING_MISMATCH",
  PAYMENT_MISMATCH: "PAYMENT_MISMATCH",
  /** Only cash may exceed the total; change is given in cash. */
  CHANGE_NOT_CASH: "CHANGE_NOT_CASH",
  DISCOUNT_LIMIT: "DISCOUNT_LIMIT",
  SHIFT_NOT_OPEN: "SHIFT_NOT_OPEN",
  SHIFT_ALREADY_OPEN: "SHIFT_ALREADY_OPEN",
  HELD_CARTS_OPEN: "HELD_CARTS_OPEN",
  /** More cash would leave the drawer than the drawer holds. */
  CASH_INSUFFICIENT: "CASH_INSUFFICIENT",
  /** The shift belongs to another cashier (closing it needs `shift.manage`). */
  SHIFT_NOT_OWN: "SHIFT_NOT_OWN",
  RETURN_QTY_EXCEEDED: "RETURN_QTY_EXCEEDED",
  RETURN_WINDOW: "RETURN_WINDOW",
  VOID_NOT_SAME_DAY: "VOID_NOT_SAME_DAY",
  POINTS_INSUFFICIENT: "POINTS_INSUFFICIENT",
  POINTS_MIN_REDEEM: "POINTS_MIN_REDEEM",
  /** Points cannot pay more than the bill total (docs/07 §11.2). */
  POINTS_EXCEED_TOTAL: "POINTS_EXCEED_TOTAL",
  /** A manual discount larger than the amount it is given on. */
  DISCOUNT_EXCEEDS_AMOUNT: "DISCOUNT_EXCEEDS_AMOUNT",
  /** PRC-18: no promotion, coupon, gift, free item or discount on infant-formula products. */
  PROMOTION_RESTRICTED_ITEM: "PROMOTION_RESTRICTED_ITEM",
  /** PRC-20: the customer would buy more of the SKU than the shortage limit allows. */
  PURCHASE_LIMIT: "PURCHASE_LIMIT",
  /** PRC-07: unknown, inactive, expired or not applicable coupon. */
  COUPON_INVALID: "COUPON_INVALID",
  COUPON_MIN_BILL: "COUPON_MIN_BILL",
  COUPON_USED_UP: "COUPON_USED_UP",
  /** An ended promotion is kept as it ran; start a new one instead. */
  PROMOTION_ENDED: "PROMOTION_ENDED",
  /** A promotion that has started keeps its start; end it, or edit what it gives. */
  PROMOTION_STARTED: "PROMOTION_STARTED",
  /** A deactivated or ended promotion takes no new coupons. */
  PROMOTION_INACTIVE: "PROMOTION_INACTIVE",
  /** Coupons belong to coupon-only promotions (PRC-07). */
  COUPON_PROMOTION: "COUPON_PROMOTION",
  /** A funder must be a known supplier or brand (PRC-19). */
  FUNDER_UNKNOWN: "FUNDER_UNKNOWN",
  /** PRC-15 (D-192): nothing funded is left unclaimed for that funder, branch and period. */
  FUNDER_CLAIM_EMPTY: "FUNDER_CLAIM_EMPTY",
  /** PRC-15 (D-192): a claim covers closed days only (it ends before today). */
  FUNDER_CLAIM_PERIOD_OPEN: "FUNDER_CLAIM_PERIOD_OPEN",
  /** PRC-15 (D-192): more received than the claim still has outstanding. */
  FUNDER_CLAIM_OVERPAID: "FUNDER_CLAIM_OVERPAID",
  /** PUR-14 (D-193): flagged lines of an order proposal are still waiting for the buyer. */
  ORDER_PROPOSAL_PENDING: "ORDER_PROPOSAL_PENDING",
  /** PUR-14 (D-193): no accepted line with a supplier and a quantity is left to order. */
  ORDER_PROPOSAL_EMPTY: "ORDER_PROPOSAL_EMPTY",
  /** PUR-15 (D-194): the order would take a month's open-to-buy budget past its limit. */
  OTB_EXCEEDED: "OTB_EXCEEDED",
  /** PUR-15 (D-194): the warehouse does not hold what the allocation plan sends out. */
  ALLOCATION_SHORT: "ALLOCATION_SHORT",
  /** POS-27 (D-195): change cannot be kept this way (off, no customer, too much, no programme). */
  CHANGE_CREDIT_INVALID: "CHANGE_CREDIT_INVALID",
  /** POS-33 (D-195): no number or address to send the e-receipt to. */
  E_RECEIPT_NO_ADDRESS: "E_RECEIPT_NO_ADDRESS",
  /** CUS-13 (D-197): a minor's "yes" must be given by a parent or guardian. */
  GUARDIAN_CONSENT_REQUIRED: "GUARDIAN_CONSENT_REQUIRED",
  /** CRD-23 (D-199): the month has not ended, or it has no credit sales for the customer. */
  CREDIT_MONTH_INVOICE_INVALID: "CREDIT_MONTH_INVOICE_INVALID",
  /** CRD-19 (D-201): remote repayment is off, nothing is owed, or the amount is outside the limits. */
  CREDIT_REPAYMENT_INVALID: "CREDIT_REPAYMENT_INVALID",
  /** CRD-20 (D-202): auto-debit is off or not offered, or the agreement cannot change now. */
  CREDIT_AUTO_DEBIT_INVALID: "CREDIT_AUTO_DEBIT_INVALID",
  /** A quantity tier must be cheaper than the SKU's price and within its MRP (PRC-08). */
  PRICE_TIER_NOT_LOWER: "PRICE_TIER_NOT_LOWER",
  /** A SKU with stock on hand cannot become a bundle (CAT-09). */
  BUNDLE_HAS_STOCK: "BUNDLE_HAS_STOCK",
  /** A bundle holds no stock of its own: its components move instead (CAT-09). */
  BUNDLE_NOT_STOCKED: "BUNDLE_NOT_STOCKED",
  /** A bundle cannot contain a bundle or itself, and a component cannot become a bundle. */
  BUNDLE_NESTED: "BUNDLE_NESTED",

  // Catalog (phase 2)
  /** Categories nest at most `MAX_CATEGORY_DEPTH` levels deep. */
  CATEGORY_DEPTH: "CATEGORY_DEPTH",
  CATEGORY_CYCLE: "CATEGORY_CYCLE",
  /** A category, brand or unit still used by active products (or sub-categories) cannot close. */
  CATEGORY_IN_USE: "CATEGORY_IN_USE",
  BRAND_IN_USE: "BRAND_IN_USE",
  UNIT_IN_USE: "UNIT_IN_USE",
  /** Deactivated master data cannot be assigned. */
  CATEGORY_INACTIVE: "CATEGORY_INACTIVE",
  BRAND_INACTIVE: "BRAND_INACTIVE",
  UNIT_INACTIVE: "UNIT_INACTIVE",
  /** Piece goods need a counted unit; weight and volume goods a fractional one. */
  SALE_TYPE_UNIT: "SALE_TYPE_UNIT",
  /** Expiry tracking cannot change while the product has stock. */
  TRACK_EXPIRY_LOCKED: "TRACK_EXPIRY_LOCKED",
  /** A product keeps at least one active variant; the default variant cannot be blocked alone. */
  LAST_VARIANT: "LAST_VARIANT",
  MAX_IMAGES: "MAX_IMAGES",

  // Purchasing and inventory (phase 2)
  SUPPLIER_INACTIVE: "SUPPLIER_INACTIVE",
  /** Receipts need an approved (or partly received) purchase order of the same supplier. */
  PO_NOT_OPEN: "PO_NOT_OPEN",
  PO_SUPPLIER_MISMATCH: "PO_SUPPLIER_MISMATCH",
  /** Lines below the supplier's minimum order or not in whole packs must be acknowledged (PUR-10). */
  PO_WARNINGS_UNACKNOWLEDGED: "PO_WARNINGS_UNACKNOWLEDGED",
  /** More is received than is still open on the purchase order line. */
  PO_QTY_EXCEEDED: "PO_QTY_EXCEEDED",
  /** Expiry-tracked products need an expiry date on every receipt and opening line. */
  EXPIRY_REQUIRED: "EXPIRY_REQUIRED",
  /** A goods receipt with cost warnings is posted only after they are acknowledged (PUR-06). */
  COST_WARNINGS_UNACKNOWLEDGED: "COST_WARNINGS_UNACKNOWLEDGED",
  /** The supplier's invoice number is already on a posted receipt of that supplier (PUR-08). */
  DUPLICATE_SUPPLIER_INVOICE: "DUPLICATE_SUPPLIER_INVOICE",
  LOCATION_INACTIVE: "LOCATION_INACTIVE",
  /** A location with stock, or the branch's default location, cannot be deactivated. */
  LOCATION_IN_USE: "LOCATION_IN_USE",
  /** Another open count already covers this location. */
  COUNT_IN_PROGRESS: "COUNT_IN_PROGRESS",
  /** A label lacks content the law requires (CAT-25); `details.lines` lists what is missing. */
  LABEL_INCOMPLETE: "LABEL_INCOMPLETE",
  /** The product's registration (BFSA) has expired; its packs may not be labelled. */
  REGISTRATION_EXPIRED: "REGISTRATION_EXPIRED",
  /** The outputs of a repack need more than its input. */
  REPACK_EXCEEDS_INPUT: "REPACK_EXCEEDS_INPUT",
  /** An import preview has errors (commit with skipInvalid) or has expired. */
  IMPORT_HAS_ERRORS: "IMPORT_HAS_ERRORS",
  IMPORT_EXPIRED: "IMPORT_EXPIRED",

  /** Paying with store credit needs a customer whose store credit covers it. */
  STORE_CREDIT_INSUFFICIENT: "STORE_CREDIT_INSUFFICIENT",
  /** A sale can be voided only on its own business date; later it is returned. */
  VOID_USE_RETURN: "VOID_USE_RETURN",
  /** A voided sale cannot be returned or voided again. */
  SALE_VOIDED: "SALE_VOIDED",
  /** A deactivated customer cannot buy as a member, earn points or be given credit. */
  CUSTOMER_INACTIVE: "CUSTOMER_INACTIVE",
  /**
   * D-276: a customer known only by a mobile number is asked for a name before credit (bokeya)
   * is opened for them.
   */
  CUSTOMER_NAME_REQUIRED: "CUSTOMER_NAME_REQUIRED",

  // Credit (phase 3)
  CREDIT_ACCOUNT_INACTIVE: "CREDIT_ACCOUNT_INACTIVE",
  CREDIT_LIMIT: "CREDIT_LIMIT",
  CREDIT_OVERDUE: "CREDIT_OVERDUE",
  /** CRD-14: the account may not buy on credit at this branch or in this channel. */
  CREDIT_BRANCH_NOT_ALLOWED: "CREDIT_BRANCH_NOT_ALLOWED",
  CREDIT_CHANNEL_NOT_ALLOWED: "CREDIT_CHANNEL_NOT_ALLOWED",
  /** CRD-14: one bill above the account's per-bill maximum. */
  CREDIT_OVER_SALE_MAX: "CREDIT_OVER_SALE_MAX",
  CREDIT_OVERRIDE_CEILING: "CREDIT_OVERRIDE_CEILING",
  /** A payment, return or credit adjustment larger than what the customer owes. */
  CREDIT_EXCEEDS_BALANCE: "CREDIT_EXCEEDS_BALANCE",
  /** The customer already has a credit account. */
  CREDIT_ACCOUNT_EXISTS: "CREDIT_ACCOUNT_EXISTS",
  /** The branch does not take this payment method (ORG-07, `payments.enabledMethods`). */
  PAYMENT_METHOD_DISABLED: "PAYMENT_METHOD_DISABLED",
  /** POS-32: a tax invoice above the threshold needs the buyer's name and address. */
  BUYER_DETAILS_REQUIRED: "BUYER_DETAILS_REQUIRED",
  /** POS-28: an offline bill uploaded later than `sales.offlineMaxAgeHours`. */
  OFFLINE_UPLOAD_TOO_OLD: "OFFLINE_UPLOAD_TOO_OLD",
  /** POS-28: an offline bill made outside the cashier's open shift on this counter. */
  OFFLINE_OUTSIDE_SHIFT: "OFFLINE_OUTSIDE_SHIFT",
  /** POS-28, docs/07 §8.8: offline credit above the offline cap (no override). */
  OFFLINE_CREDIT_CAP: "OFFLINE_CREDIT_CAP",
  /** docs/08 §3 (D-252): a desktop counter's invoice number is not from its own series. */
  INVOICE_NUMBER_INVALID: "INVOICE_NUMBER_INVALID",
  /** docs/08 §2: the registration code is wrong, used or older than 15 minutes. */
  REGISTRATION_CODE_INVALID: "REGISTRATION_CODE_INVALID",
  /** docs/08 §7: the counter still has unsent documents (export them first, or force). */
  TERMINAL_HAS_UNSENT: "TERMINAL_HAS_UNSENT",
  /** DSK-03: registration codes are only for desktop counters. */
  TERMINAL_NOT_DESKTOP: "TERMINAL_NOT_DESKTOP",
  /** ACC-01: a posting names a ledger account that was switched off. */
  ACCOUNT_INACTIVE: "ACCOUNT_INACTIVE",
  /** ACC-01: system accounts stay active; a parent must be of the same type. */
  ACCOUNT_SYSTEM: "ACCOUNT_SYSTEM",
  ACCOUNT_PARENT_TYPE: "ACCOUNT_PARENT_TYPE",
  /** ORG-09: the lock date is never in the future; only the owner moves it back. */
  PERIOD_LOCK_INVALID: "PERIOD_LOCK_INVALID",
  /** PAY-01: the cash account does not suit the method, branch, or is switched off. */
  PAYMENT_ACCOUNT_INVALID: "PAYMENT_ACCOUNT_INVALID",
  /** PAY-01: allocations above the payment, a bill's open amount, or to another supplier's bill. */
  ALLOCATION_INVALID: "ALLOCATION_INVALID",
  /** PAY-01: the payment was voided already, or its cheque has left "pending". */
  PAYMENT_VOIDED: "PAYMENT_VOIDED",
  /** PAY-06: a cheque moves only from pending to cleared, bounced or cancelled. */
  CHEQUE_STATUS: "CHEQUE_STATUS",
  /** PAY-03: tills move through shift drops and cash in/out, not transfers. */
  TRANSFER_ACCOUNT_INVALID: "TRANSFER_ACCOUNT_INVALID",
  /** PAY-05: the payment is not an MFS payment, or was verified already. */
  MFS_VERIFY_INVALID: "MFS_VERIFY_INVALID",
  /** ACC-03: the category is switched off or not on an expense account. */
  EXPENSE_CATEGORY_INVALID: "EXPENSE_CATEGORY_INVALID",
  /** ACC-03/05: the document was reversed already. */
  ALREADY_REVERSED: "ALREADY_REVERSED",
  /** ACC-05: a manual journal names a sub-ledger account or one switched off. */
  JOURNAL_ACCOUNT_LOCKED: "JOURNAL_ACCOUNT_LOCKED",
  /** VAT-05: the return is not posted, has no VAT, or has its note already. */
  VAT_NOTE_INVALID: "VAT_NOTE_INVALID",
  /** CUS-06: the customer is merged already, the same one, or still owes on credit. */
  CUSTOMER_MERGE_BLOCKED: "CUSTOMER_MERGE_BLOCKED",
  /** ORG-14: a value already in force is never removed; enter a new one instead. */
  STATUTORY_IN_FORCE: "STATUTORY_IN_FORCE",
  /** INV-11: a receipt or transfer would take the branch above its legal holding. */
  HOLDING_LIMIT: "HOLDING_LIMIT",
  /** CRD-22: the provision already matches what is owed; there is nothing to post. */
  PROVISION_UNCHANGED: "PROVISION_UNCHANGED",
  /** VAT-14: a note above the threshold needs the recipient's name, address and BIN. */
  VAT_NOTE_RECIPIENT_REQUIRED: "VAT_NOTE_RECIPIENT_REQUIRED",
  /** VAT-16: only a posted purchase blocked for want of a Mushak-6.3 can be claimed late. */
  VAT_CLAIM_INVALID: "VAT_CLAIM_INVALID",
  /** VAT-16: the claim deadline for this invoice has passed. */
  VAT_CLAIM_EXPIRED: "VAT_CLAIM_EXPIRED",
  /** NTF-02: a template text uses a placeholder its message does not offer. */
  SMS_TEMPLATE_INVALID: "SMS_TEMPLATE_INVALID",
  /** ONL-02…04: the order cannot be placed as it is; `details.problems` says why. */
  CHECKOUT_BLOCKED: "CHECKOUT_BLOCKED",
  /** ONL-06: every line must be picked, shorted, substituted or removed before packing. */
  ORDER_NOT_PICKED: "ORDER_NOT_PICKED",
  /** ONL-07: the order cannot become a sale as it stands (stock, credit, prices); see details. */
  ORDER_NOT_BILLABLE: "ORDER_NOT_BILLABLE",
  /** ONL-08: the cash taken does not match what is due. */
  COD_MISMATCH: "COD_MISMATCH",
  /** ONL-08: the person cannot deliver for this branch. */
  RIDER_INVALID: "RIDER_INVALID",
  /** ONL-32: the rider would hold more cash than allowed; hand in first. */
  RIDER_CASH_LIMIT: "RIDER_CASH_LIMIT",
  /** ONL-32: a deposit is one rider's cash. */
  COD_RIDERS_MIXED: "COD_RIDERS_MIXED",
  /** ONL-19: the customer chose "leave it out", or a call first, for this product. */
  SUBSTITUTION_NOT_ALLOWED: "SUBSTITUTION_NOT_ALLOWED",
  /** ONL-02: open orders are booked into this slot's window; add a new slot instead. */
  DELIVERY_SLOT_BOOKED: "DELIVERY_SLOT_BOOKED",
  /** ONL-13: only active products sold online can be featured. */
  PRODUCT_NOT_ONLINE: "PRODUCT_NOT_ONLINE",

  // Warehouse (phase 6)
  /** WMS-01: a warehouse has no tills — no terminals, shifts or POS sales. */
  WAREHOUSE_NO_TILLS: "WAREHOUSE_NO_TILLS",
  /** WMS-02: the bin would hold more than its capacity. */
  BIN_CAPACITY_EXCEEDED: "BIN_CAPACITY_EXCEEDED",
  /** WMS-02: the bin, or the location's unbinned stock, does not hold that much. */
  BIN_STOCK_SHORT: "BIN_STOCK_SHORT",
  /** WMS-02: a bin holding stock cannot be deactivated or moved to another location. */
  BIN_NOT_EMPTY: "BIN_NOT_EMPTY",
  /** WMS-02: the bin is deactivated, or belongs to another location. */
  BIN_UNAVAILABLE: "BIN_UNAVAILABLE",
  /** WMS-03: the put-away task is already done or cancelled. */
  PUTAWAY_CLOSED: "PUTAWAY_CLOSED",
  /** WMS-09: more would be checked than the receipt line brought in. */
  QUALITY_QTY_EXCEEDED: "QUALITY_QTY_EXCEEDED",
  /** WMS-09: only a quarantine not yet released can be released. */
  QUALITY_NOT_RELEASABLE: "QUALITY_NOT_RELEASABLE",
  /** WMS-09: only a posted receipt can be quality-checked. */
  RECEIPT_NOT_POSTED: "RECEIPT_NOT_POSTED",
  /** WMS-04: the branch is at or above its levels for everything the warehouse holds. */
  NOTHING_TO_REPLENISH: "NOTHING_TO_REPLENISH",
  /** WMS-04: requests go to a warehouse branch. */
  NOT_A_WAREHOUSE: "NOT_A_WAREHOUSE",
  /** WMS-04: the warehouse does not have that much free to send. */
  WAREHOUSE_STOCK_SHORT: "WAREHOUSE_STOCK_SHORT",
  /** WMS-05: the scanned bin or product is not the one on the pick line. */
  PICK_SCAN_MISMATCH: "PICK_SCAN_MISMATCH",
  /** WMS-05: every line must be scanned before the list is complete. */
  PICK_INCOMPLETE: "PICK_INCOMPLETE",
  /** WMS-06: the transfer's pick lists must be packed before it ships. */
  SHIPMENT_NOT_PACKED: "SHIPMENT_NOT_PACKED",
  /** WMS-06: a shipment leaves with a vehicle and a driver. */
  SHIPMENT_NEEDS_TRANSPORT: "SHIPMENT_NEEDS_TRANSPORT",
  /** WMS-06/07: the transfer moves with its shipment; dispatch or receive it there. */
  TRANSFER_HAS_SHIPMENT: "TRANSFER_HAS_SHIPMENT",
  /** WMS-08: more would be forwarded than the receipt brought in. */
  CROSS_DOCK_QTY_EXCEEDED: "CROSS_DOCK_QTY_EXCEEDED",
  /** CAT-15: a serial-tracked line needs one serial per piece. */
  SERIALS_REQUIRED: "SERIALS_REQUIRED",
  /** WMS-11: the serial is unknown, not in stock at the branch, or not of this product. */
  SERIAL_INVALID: "SERIAL_INVALID",
  /** WMS-11: the product already has a unit with this serial. */
  SERIAL_DUPLICATE: "SERIAL_DUPLICATE",
  /** WMS-11: more serials than units in stock without one. */
  SERIALS_EXCEED_STOCK: "SERIALS_EXCEED_STOCK",

  // Procurement (phase 6)
  /** SRM-01: a line has no supplier (no preferred one, none chosen). */
  SUPPLIER_NOT_CHOSEN: "SUPPLIER_NOT_CHOSEN",
  /** SRM-01/02: no cost is known for the supplier and product; give one. */
  COST_UNKNOWN: "COST_UNKNOWN",
  /** SRM-01: nothing approved is left to order. */
  NOTHING_TO_ORDER: "NOTHING_TO_ORDER",
  /** SRM-02: the supplier was not invited to this RFQ. */
  SUPPLIER_NOT_INVITED: "SUPPLIER_NOT_INVITED",
  /** SRM-02: a line can only go to a supplier that quoted it. */
  NOT_QUOTED: "NOT_QUOTED",
  /** SRM-11: the person who prepared a price list cannot approve it. */
  SAME_PREPARER: "SAME_PREPARER",
  /** SRM-04: accruals run for a whole calendar month, quarter or year. */
  NOT_CALENDAR_PERIOD: "NOT_CALENDAR_PERIOD",
  /** SRM-04: more would be settled than is outstanding. */
  OVER_SETTLED: "OVER_SETTLED",
  /** SRM-07: more would be shipped than is still to come on the order line. */
  ASN_QTY_EXCEEDED: "ASN_QTY_EXCEEDED",
  /** SRM-09: consignment receipts carry no VAT; it comes on the supplier's settlement bill. */
  CONSIGNMENT_VAT: "CONSIGNMENT_VAT",
  /** SRM-09: stock of a consignment supplier and own stock cannot be mixed on a document. */
  CONSIGNMENT_BATCH: "CONSIGNMENT_BATCH",
  /** SRM-09: the supplier still has goods held or sales not settled. */
  CONSIGNMENT_OPEN: "CONSIGNMENT_OPEN",
  /** SRM-09: a settlement must end after the previous one. */
  CONSIGNMENT_PERIOD: "CONSIGNMENT_PERIOD",
  /** SRM-09: nothing was sold or used up since the last settlement. */
  NOTHING_TO_SETTLE: "NOTHING_TO_SETTLE",
  /** FIN-02: depreciation runs go forward month by month and never into the future. */
  DEPRECIATION_PERIOD: "DEPRECIATION_PERIOD",
  /** FIN-02: the asset is no longer in use (disposed of or written off). */
  ASSET_NOT_ACTIVE: "ASSET_NOT_ACTIVE",
  /** FIN-09: instalments are paid in order, once. */
  LOAN_INSTALMENT: "LOAN_INSTALMENT",
  /** FIN-03: the statement does not add up (opening + lines ≠ closing, or a running balance). */
  BANK_STATEMENT_UNBALANCED: "BANK_STATEMENT_UNBALANCED",
  /** FIN-03: the account already has a statement covering some of these days. */
  BANK_STATEMENT_OVERLAP: "BANK_STATEMENT_OVERLAP",
  /** FIN-03: a match needs the same amount, on this bank account, not matched elsewhere. */
  BANK_MATCH_INVALID: "BANK_MATCH_INVALID",
  /** FIN-03: every line must be matched or ignored before the statement is reconciled. */
  BANK_NOT_RECONCILED: "BANK_NOT_RECONCILED",
  /** FIN-03: a reconciled statement does not change. */
  BANK_STATEMENT_LOCKED: "BANK_STATEMENT_LOCKED",
  /** FIN-08: withholding is switched off, or the rule does not apply to this payment. */
  WITHHOLDING_NOT_APPLICABLE: "WITHHOLDING_NOT_APPLICABLE",
  /** FIN-18: the supplier has no PSR covering the payment date and the setting blocks the payment. */
  PSR_REQUIRED: "PSR_REQUIRED",
  /** FIN-08: deposited withholdings stay; the payment cannot be voided. */
  WITHHOLDING_DEPOSITED: "WITHHOLDING_DEPOSITED",
  /** FIN-10: the fiscal year is not in the state this step needs. */
  FISCAL_YEAR_STATE: "FISCAL_YEAR_STATE",
  /** HRM-13: above 10 h a day or 60 h a week, or a week without a day off. */
  ROSTER_LIMIT: "ROSTER_LIMIT",
  /** HRM-04: already clocked in (or out), or not clocked in yet. */
  CLOCK_STATE: "CLOCK_STATE",
  /** HRM-04: the phone is outside the branch's clock-in area. */
  OUTSIDE_GEOFENCE: "OUTSIDE_GEOFENCE",
  /** HRM-05: not enough leave left of this type. */
  LEAVE_BALANCE: "LEAVE_BALANCE",
  /** HRM-05: the employee already has leave on some of these days. */
  LEAVE_OVERLAP: "LEAVE_OVERLAP",
  /** HRM-07: the payroll run (or final settlement) is not in the state this step needs. */
  PAYROLL_STATE: "PAYROLL_STATE",
  /** HRM-07: someone in this run is already in another live run of the period. */
  PAYROLL_OVERLAP: "PAYROLL_OVERLAP",
  /** HRM-10: the employee has payroll still open, or is already separated. */
  SETTLEMENT_BLOCKED: "SETTLEMENT_BLOCKED",
  /** ORG-13: the branches or accounts belong to different legal entities. */
  LEGAL_ENTITY_MISMATCH: "LEGAL_ENTITY_MISMATCH",
  /** D-159 (Q-ORG13): an inter-company settlement above what is still owed, or before dispatch. */
  INTERCOMPANY_SETTLEMENT: "INTERCOMPANY_SETTLEMENT",
  /** AUTH-13: a supplier-portal account needs a mobile number for the sign-in code. */
  SECOND_STEP_UNAVAILABLE: "SECOND_STEP_UNAVAILABLE",
  /** OPS-10: a role of the account requires the authenticator; set it up to continue. */
  TOTP_ENROLMENT_REQUIRED: "TOTP_ENROLMENT_REQUIRED",
  /** OPS-10: the authenticator cannot be switched off while a role requires it. */
  TOTP_REQUIRED: "TOTP_REQUIRED",
  /** OPS-10: the authenticator is already set up (switch it off first to change it). */
  TOTP_ALREADY_ON: "TOTP_ALREADY_ON",
  /** OPS-10: the step needs the authenticator to be set up. */
  TOTP_NOT_ON: "TOTP_NOT_ON",
  /** OPS-10: the authenticator code is wrong, expired or already used. */
  SECOND_FACTOR_CODE_INVALID: "SECOND_FACTOR_CODE_INVALID",
  /** 06 §12a: this network is not on the back-office allow-list. */
  IP_NOT_ALLOWED: "IP_NOT_ALLOWED",
  /** 06 §12a: the allow-list would shut out the network it is being saved from. */
  IP_ALLOWLIST_LOCKOUT: "IP_ALLOWLIST_LOCKOUT",
  /** PUR-12: a line's label is not checked, or is not compliant and posting is blocked. */
  LABEL_CHECK: "LABEL_CHECK",
  /** PUR-13: no benchmark price for this product at this centre today. */
  FARM_BENCHMARK_MISSING: "FARM_BENCHMARK_MISSING",
  /** PAY-08/09: the payment batch is not in the state this step needs. */
  PAYMENT_BATCH_STATE: "PAYMENT_BATCH_STATE",
  /** PAY-08: the supplier has no active bank account (with a routing number) to pay into. */
  PAYEE_ACCOUNT_MISSING: "PAYEE_ACCOUNT_MISSING",
  /** FIN-13: the month is outside the lease, or booked already, or an earlier one is not. */
  LEASE_MONTH: "LEASE_MONTH",
  /** FIN-20: more advance tax adjusted than is left. */
  ADVANCE_TAX_EXCEEDED: "ADVANCE_TAX_EXCEEDED",
  /** VAT-13: the Mushak-4.3 declaration is not in the state this step needs. */
  VAT_COEFFICIENT_STATE: "VAT_COEFFICIENT_STATE",
  /** SUP-17: the supplier invoice is not in the state this step needs. */
  SUPPLIER_INVOICE_STATE: "SUPPLIER_INVOICE_STATE",
  /** SUP-14: the compliance update is not in the state this step needs, or one is pending. */
  COMPLIANCE_REQUEST_STATE: "COMPLIANCE_REQUEST_STATE",
  /** SUP-16: the slot is full, outside dock hours or too far ahead, or the booking is past. */
  DOCK_SLOT_UNAVAILABLE: "DOCK_SLOT_UNAVAILABLE",
  /** SUP-16 / SUP-13: not in the state this step needs. */
  DOCK_APPOINTMENT_STATE: "DOCK_APPOINTMENT_STATE",
  PRODUCT_PROPOSAL_STATE: "PRODUCT_PROPOSAL_STATE",
  /** HRM-14: a woman rostered between 10 pm and 6 am without a written consent on the day. */
  NIGHT_WORK_CONSENT: "NIGHT_WORK_CONSENT",
  /** HRM-18: wages by bank or wallet without the employee's written consent. */
  DIGITAL_WAGE_CONSENT: "DIGITAL_WAGE_CONSENT",
  /** HRM-19: the case cannot move to that status, or is closed. */
  HR_CASE_STATE: "HR_CASE_STATE",
  /** HRM-15: maternity leave not allowed (not a woman, overlaps, wrong state). */
  MATERNITY_LEAVE: "MATERNITY_LEAVE",
  /** HRM-17: nothing to deposit for the month, or it was deposited. */
  SALARY_TAX_DEPOSIT: "SALARY_TAX_DEPOSIT",
  /** CMP: the licence, inspection or filing is not in the state this step needs. */
  COMPLIANCE_STATE: "COMPLIANCE_STATE",
  /** VAT-21: a legal hold stops this (erasure, release by its own placer, a released hold). */
  LEGAL_HOLD: "LEGAL_HOLD",
  /** CUS-09…14 (D-243): a privacy step out of order, a notice the risk needs, a held erasure. */
  PRIVACY: "PRIVACY",
  /** CLD: the unit, deviation or reading is not in the state this step needs (still out of range…). */
  COLD_CHAIN_STATE: "COLD_CHAIN_STATE",
  /** CLD-03: a delivery with chilled or frozen goods needs a passed cool-box check first. */
  COLD_CHECK_REQUIRED: "COLD_CHECK_REQUIRED",
  /** PRD: the recipe is not in the state this step needs (only drafts change, one active per item). */
  RECIPE_STATE: "RECIPE_STATE",
  /** PRD: the production order is not in the state this step needs. */
  PRODUCTION_STATE: "PRODUCTION_STATE",
  /** 7.X1: medicines are not sold here (module off, no valid drug licence). */
  PHARMACY_UNAVAILABLE: "PHARMACY_UNAVAILABLE",
  /** 7.X1: prescription-only medicines need a recorded prescription naming them. */
  PRESCRIPTION_REQUIRED: "PRESCRIPTION_REQUIRED",
  /** 7.X1: the prescription is expired, cancelled, of another branch or does not cover the quantity. */
  PRESCRIPTION_INVALID: "PRESCRIPTION_INVALID",
  /** 7.X1: only a pharmacist (`pharmacy.dispense`) sells prescription-only medicines. */
  PHARMACIST_REQUIRED: "PHARMACIST_REQUIRED",
  /** 7.X1: a medicine arrives with less shelf life than `pharmacy.minShelfLifeDaysOnReceipt`. */
  SHORT_SHELF_LIFE: "SHORT_SHELF_LIFE",
  /** 7.X1: medicines are bought only from a supplier with a valid drug licence. */
  SUPPLIER_DRUG_LICENCE: "SUPPLIER_DRUG_LICENCE",
  /** 7.X1: medicines need a batch number. */
  BATCH_REQUIRED: "BATCH_REQUIRED",
  /** WFL-01: the caller is not an approver of the request's current level (nor their delegate). */
  APPROVAL_NOT_ELIGIBLE: "APPROVAL_NOT_ELIGIBLE",
  /** WFL-04: one person approves at most one level of a request. */
  APPROVAL_ALREADY_GIVEN: "APPROVAL_ALREADY_GIVEN",
  /** WFL: the request is no longer pending (decided, cancelled, or the document changed). */
  APPROVAL_STATE: "APPROVAL_STATE",
  /** WFL-02: a delegation to oneself, overlapping, or to someone who cannot approve. */
  DELEGATION_INVALID: "DELEGATION_INVALID",
  /** MKT-01: active tiers need distinct ranks and a minimum spend that rises with the rank. */
  TIER_LADDER: "TIER_LADDER",
  /** MKT-02: a dynamic segment's members follow its rules; a static one is changed by hand. */
  SEGMENT_STATIC: "SEGMENT_STATIC",
  /** MKT-07: programme off, self-referral, an existing buyer, or already referred. */
  REFERRAL_INVALID: "REFERRAL_INVALID",
  /** MKT-05: unknown, not sold, blocked or expired gift card. */
  GIFT_CARD_INVALID: "GIFT_CARD_INVALID",
  /** MKT-05: the card's balance does not cover the payment or correction. */
  GIFT_CARD_INSUFFICIENT: "GIFT_CARD_INSUFFICIENT",
  /** MKT-05: a card's load outside `payments.giftCardMinPaisa`…`payments.giftCardMaxPaisa`. */
  GIFT_CARD_AMOUNT: "GIFT_CARD_AMOUNT",
  /** APP-11 (D-265): the substitute was already answered, or its time ran out. */
  SUBSTITUTION_PROPOSAL_CLOSED: "SUBSTITUTION_PROPOSAL_CLOSED",
  /** D-254: a desktop counter's gift card or wallet hold is unknown, used, given back or different. */
  STORED_VALUE_HOLD_INVALID: "STORED_VALUE_HOLD_INVALID",
  /** MKT-06: a top-up would take the wallet above `payments.walletMaxBalancePaisa`. */
  WALLET_LIMIT: "WALLET_LIMIT",
  /** INT-01/02: the gateway or the branch's Bangla QR is not set up, or is switched off. */
  PAYMENT_PROVIDER_UNAVAILABLE: "PAYMENT_PROVIDER_UNAVAILABLE",
  /** POS-25: a Bangla QR payment must use a paid QR of this branch for exactly this amount. */
  PAYMENT_INTENT_INVALID: "PAYMENT_INTENT_INVALID",
  /** ONL-14: an order paid online cannot move on until its payment is in. */
  ORDER_PAYMENT_PENDING: "ORDER_PAYMENT_PENDING",
  /** INT-01: more would go back than is left unused on the payment. */
  PAYMENT_REFUND_EXCEEDS: "PAYMENT_REFUND_EXCEEDS",
  /** PAY-07: Σ lines − Σ fees ≠ net, or lines not ours while exceptions were not accepted. */
  SETTLEMENT_MISMATCH: "SETTLEMENT_MISMATCH",
  /** PAY-11 (D-203): the payment is not paid, the amount is more than is left, or it is closed. */
  PAYMENT_DISPUTE_INVALID: "PAYMENT_DISPUTE_INVALID",
  /** ONL-24 (D-207): not delivered, past the report window, or more units than were delivered. */
  ORDER_PROBLEM_INVALID: "ORDER_PROBLEM_INVALID",
  /** ONL-26 (D-208): free text after WhatsApp's 24-hour window; send the follow-up template. */
  WHATSAPP_WINDOW_CLOSED: "WHATSAPP_WINDOW_CLOSED",
  /** ONL-27 (D-209): a slot bin of another branch, not pickable, or a product not sold here. */
  DARK_STORE_SLOT_INVALID: "DARK_STORE_SLOT_INVALID",
  /** ONL-28 (D-209): an order that cannot go on this trip (state, branch, rider, another trip). */
  RIDER_TRIP_INVALID: "RIDER_TRIP_INVALID",
  /** ONL-28 (D-209): the bags scanned at handover are not exactly the trip's orders. */
  RIDER_TRIP_SCAN_MISMATCH: "RIDER_TRIP_SCAN_MISMATCH",
  /** ONL-29 (D-210): no voice provider, no virtual number, or no phone on the caller's account. */
  MASKED_CALL_UNAVAILABLE: "MASKED_CALL_UNAVAILABLE",
  /** ONL-29 (D-210): not the order's rider or picker, the order is not at that stage, or too many calls. */
  MASKED_CALL_NOT_ALLOWED: "MASKED_CALL_NOT_ALLOWED",
  /** ONL-18, INT-03: no courier is set up for the branch, or the courier refused the parcel. */
  COURIER_UNAVAILABLE: "COURIER_UNAVAILABLE",
  /** CAT-23 (D-190): the order holds items a courier may not carry. */
  COURIER_UNSAFE_ITEMS: "COURIER_UNSAFE_ITEMS",
  /** INT-14 (D-215): the address is not mapped to the courier's city / zone / area ids yet. */
  COURIER_LOCATION_UNMAPPED: "COURIER_LOCATION_UNMAPPED",
  /** INT-13 (D-215): the phone check says high risk; a COD parcel needs `acceptRisk` and the right. */
  COURIER_RISK_HIGH: "COURIER_RISK_HIGH",
  /** PRC-16 (D-191): bank reward points need a card of a bank that takes them. */
  BANK_POINTS_UNKNOWN_BANK: "BANK_POINTS_UNKNOWN_BANK",
  /** INT-03: the order is not a packed courier order, or already has a live booking. */
  COURIER_BOOKING_INVALID: "COURIER_BOOKING_INVALID",
  /** ONL-15: the branch asks for proof of delivery (the customer's code or a photo). */
  DELIVERY_PROOF_REQUIRED: "DELIVERY_PROOF_REQUIRED",
  /** ONL-15: the customer's delivery code is wrong, or too many wrong tries. */
  DELIVERY_CODE_INVALID: "DELIVERY_CODE_INVALID",
  /** ONL-15: the rider sent a route that is not exactly their open orders. */
  RIDER_ROUTE_INVALID: "RIDER_ROUTE_INVALID",
  /** ONL-17: the scheduled order cannot be kept as asked (date, branch, products, address). */
  ORDER_SCHEDULE_INVALID: "ORDER_SCHEDULE_INVALID",
  /** ONL-17: the customer has the most scheduled orders allowed. */
  ORDER_SCHEDULE_LIMIT: "ORDER_SCHEDULE_LIMIT",
  /** B2B-01: the customer is not set up as a business customer, or is on hold or closed. */
  BUSINESS_CUSTOMER_INACTIVE: "BUSINESS_CUSTOMER_INACTIVE",
  /** B2B-01: another active buyer signs in with that phone. */
  BUYER_PHONE_TAKEN: "BUYER_PHONE_TAKEN",
  /** B2B-08: the order is below the company's minimum. */
  B2B_MIN_ORDER: "B2B_MIN_ORDER",
  /** B2B-08: the company does not take deliveries on that day. */
  B2B_DELIVERY_DAY: "B2B_DELIVERY_DAY",
  /** B2B-04: the quote has passed its validity date. */
  QUOTE_EXPIRED: "QUOTE_EXPIRED",
  /** B2B-04: a challan asks for more than is still open on the order. */
  CHALLAN_EXCEEDS_ORDER: "CHALLAN_EXCEEDS_ORDER",
  /** B2B-05: business invoices go on the company's credit account, which must allow B2B. */
  B2B_CREDIT_REQUIRED: "B2B_CREDIT_REQUIRED",
  /** B2B-03: an order sheet line names a product the portal cannot sell. */
  B2B_UNKNOWN_PRODUCT: "B2B_UNKNOWN_PRODUCT",
  /** ADS-02: an ad bill would be for nothing (fee billed, or nothing delivered since the last). */
  NOTHING_TO_BILL: "NOTHING_TO_BILL",
  /** CRD-08: a due reminder needs an open amount on the account. */
  NOTHING_DUE: "NOTHING_DUE",
  /** CRD-08: the customer has no mobile number to text. */
  CUSTOMER_NO_PHONE: "CUSTOMER_NO_PHONE",
  /** ADM-03: a table has more rows than one spreadsheet sheet holds; export it as CSV. */
  EXPORT_TOO_LARGE: "EXPORT_TOO_LARGE",
  /** AIA-01: the assistant is switched off, or the server has no AI provider. */
  ASSISTANT_UNAVAILABLE: "ASSISTANT_UNAVAILABLE",
  /** AIA-01: the asker used today's questions (`assistant.dailyQuestionsPerUser`). */
  ASSISTANT_DAILY_LIMIT: "ASSISTANT_DAILY_LIMIT",
  /** AIA-01: the conversation holds its most questions; start a new one. */
  ASSISTANT_CONVERSATION_FULL: "ASSISTANT_CONVERSATION_FULL",
  /** AIA-01: only a draft or published SOP document can change. */
  SOP_ARCHIVED: "SOP_ARCHIVED",
} as const;

export type BusinessRule = (typeof BUSINESS_RULES)[keyof typeof BUSINESS_RULES];

export function isBusinessRule(value: unknown): value is BusinessRule {
  return typeof value === "string" && Object.hasOwn(BUSINESS_RULES, value);
}
