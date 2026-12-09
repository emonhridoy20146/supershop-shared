/**
 * Zod-free constants of `schemas/fiscal.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/fiscal.ts` re-exports them.
 */
import type { FiscalDeviceMode, FiscalReceiptStatus } from "../schemas/fiscal";

export const FISCAL_DEVICE_MODES = ["sdc", "efd", "pki", "simulator"] as const;

export const FISCAL_DEVICE_MODE_LABELS: Readonly<Record<FiscalDeviceMode, string>> = {
  sdc: "Sales data controller (per counter)",
  efd: "Electronic fiscal device (per branch)",
  pki: "Signed invoice (PKI certificate)",
  simulator: "Simulator (training only)",
};

/** Modes the server signs itself, inside the sale's transaction. */
export const SERVER_SIGNED_MODES = [
  "pki",
  "simulator",
] as const satisfies readonly FiscalDeviceMode[];

export const FISCAL_DEVICE_STATUSES = ["active", "retired"] as const;

export const FISCAL_RECEIPT_STATUSES = ["queued", "signed", "failed"] as const;

export const FISCAL_RECEIPT_STATUS_LABELS: Readonly<Record<FiscalReceiptStatus, string>> = {
  queued: "Waiting for the device",
  signed: "Fiscalised",
  failed: "Failed — needs attention",
};

/** A void is a same-day cancellation of a signed sale: it gets its own signed document. */
export const FISCAL_DOC_TYPES = ["sale", "return", "void"] as const;

/** Minutes before the next try after each failed attempt; after the last, the receipt fails. */
const FISCAL_RETRY_STEPS = {
  oneMinute: 1,
  fiveMinutes: 5,
  quarterHour: 15,
  oneHour: 60,
  threeHours: 180,
  halfDay: 720,
} as const;

export const FISCAL_RETRY_MINUTES: readonly number[] = Object.values(FISCAL_RETRY_STEPS);

export const FISCAL_MAX_ATTEMPTS = FISCAL_RETRY_MINUTES.length + 1;
