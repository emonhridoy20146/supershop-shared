/**
 * Gift cards and customer wallet (MKT-05, 06, POS-23, phase 7): the stored values of their
 * tables and ledgers. Request and response schemas are added by task 7.7. Balances are paisa and
 * change only through their append-only ledgers. Stored values: add new ones, never rename one.
 */

export const GIFT_CARD_STATUSES = ["inactive", "active", "blocked", "expired"] as const;
export type GiftCardStatus = (typeof GIFT_CARD_STATUSES)[number];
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
export type GiftCardMovementKind = (typeof GIFT_CARD_MOVEMENT_KINDS)[number];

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
export type WalletMovementKind = (typeof WALLET_MOVEMENT_KINDS)[number];
