/**
 * Zod-free constants of `schemas/dark-store.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/dark-store.ts` re-exports them.
 */
import type { DarkStoreSla, DarkStoreStage } from "../schemas/dark-store";

export const DARK_STORE_STAGES = ["accept", "pick", "handover"] as const;

export const DARK_STORE_STAGE_LABELS: Readonly<Record<DarkStoreStage, string>> = {
  accept: "Waiting to be picked",
  pick: "Picking",
  handover: "Waiting for a rider",
};

const DEFAULT_ACCEPT_MINUTES = 2;

const DEFAULT_PICK_MINUTES = 10;

const DEFAULT_HANDOVER_MINUTES = 5;

const DEFAULT_LEAD_MINUTES = 90;

export const DEFAULT_DARK_STORE_SLA: DarkStoreSla = {
  acceptMinutes: DEFAULT_ACCEPT_MINUTES,
  pickMinutes: DEFAULT_PICK_MINUTES,
  handoverMinutes: DEFAULT_HANDOVER_MINUTES,
  scheduledLeadMinutes: DEFAULT_LEAD_MINUTES,
};
