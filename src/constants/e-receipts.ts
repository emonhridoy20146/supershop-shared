/**
 * Zod-free constants of `schemas/e-receipts.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/e-receipts.ts` re-exports them.
 */
import type { EReceiptChannel, RoundingEntryKind } from "../schemas/e-receipts";

// Rounding ledger (POS-27) -------------------------------------------------------------------

export const ROUNDING_ENTRY_KINDS = [
  "sale_rounding",
  "return_rounding",
  "change_to_wallet",
  "change_to_points",
] as const;

export const ROUNDING_ENTRY_KIND_LABELS: Readonly<Record<RoundingEntryKind, string>> = {
  sale_rounding: "Cash rounding on a sale",
  return_rounding: "Cash rounding on a return",
  change_to_wallet: "Change kept in the wallet",
  change_to_points: "Change kept as points",
};

// E-receipts (POS-33) ------------------------------------------------------------------------

export const E_RECEIPT_CHANNELS = ["whatsapp", "email", "sms"] as const;

export const E_RECEIPT_CHANNEL_LABELS: Readonly<Record<EReceiptChannel, string>> = {
  whatsapp: "WhatsApp",
  email: "E-mail",
  sms: "SMS",
};

export const RECEIPT_CAPTURE_STATUSES = ["open", "captured", "used", "expired"] as const;
