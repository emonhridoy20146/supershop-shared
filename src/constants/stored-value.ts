/**
 * Zod-free constants of `schemas/stored-value.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/stored-value.ts` re-exports them.
 */
import type {
  GiftCardMovementKind,
  GiftCardSource,
  GiftCardStatus,
  StoredValueKind,
} from "../schemas/stored-value";

export const GIFT_CARD_STATUSES = ["inactive", "active", "blocked", "expired"] as const;

export const GIFT_CARD_STATUS_LABELS: Readonly<Record<GiftCardStatus, string>> = {
  inactive: "Not yet sold",
  active: "Active",
  blocked: "Blocked",
  expired: "Expired",
};

/** Rows of the gift-card ledger. */
export const GIFT_CARD_MOVEMENT_KINDS = [
  "sale",
  "redeem",
  "refund",
  "adjust",
  "expire",
  "reversal",
] as const;

/** Rows of the wallet ledger. */
export const WALLET_MOVEMENT_KINDS = [
  "topup",
  "spend",
  "refund",
  "cashback",
  "withdraw",
  "adjust",
  "reversal",
] as const;

// Requests and responses (task 7.7, D-169) ------------------------------------------------------

/** Money documents of stored value (one number series, `stored_value`). */
export const STORED_VALUE_KINDS = [
  "gift_card_sale",
  "gift_card_issue",
  "wallet_topup",
  "wallet_withdraw",
] as const;

export const STORED_VALUE_KIND_LABELS: Readonly<Record<StoredValueKind, string>> = {
  gift_card_sale: "Gift cards sold",
  gift_card_issue: "Complimentary gift card",
  wallet_topup: "Wallet top-up",
  wallet_withdraw: "Wallet pay-out",
};

/** How a card came to hold value: sold for money, or given free (promotional voucher). */
export const GIFT_CARD_SOURCES = ["sold", "complimentary"] as const;

export const GIFT_CARD_SOURCE_LABELS: Readonly<Record<GiftCardSource, string>> = {
  sold: "Sold",
  complimentary: "Complimentary voucher",
};

export const GIFT_CARD_MOVEMENT_KIND_LABELS: Readonly<Record<GiftCardMovementKind, string>> = {
  sale: "Loaded (sold or issued)",
  redeem: "Paid a bill",
  refund: "Refund put back on the card",
  adjust: "Adjusted by hand",
  expire: "Balance expired",
  reversal: "Given back on a void",
};

/** Gift card numbers are 16 digits; spaces and dashes as printed are ignored. */
export const GIFT_CARD_CODE_DIGITS = 16;

/** Shows a card number the way staff and receipts may see it: only the last four digits. */
export function maskGiftCardCode(last4: string): string {
  return `•••• •••• •••• ${last4}`;
}

export const GIFT_CARD_ACTIONS = ["block", "unblock"] as const;

// Wallet (MKT-06): the customer's store-credit balance, topped up with money --------------------

export const WALLET_TRANSACTION_KINDS = ["topup", "withdraw"] as const;

export const WALLET_ADJUST_KINDS = ["cashback", "adjust"] as const;
