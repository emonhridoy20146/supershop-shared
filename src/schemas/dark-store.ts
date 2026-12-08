/**
 * ONL-27 (D-209): dark-store mode for a branch that serves online orders from its shelves.
 * Slotting puts each product in a pick bin (fast movers nearest the packing bench), the pick
 * path walks an order's lines bin by bin, SLA timers watch each stage of an order (waiting to be
 * picked, picking, waiting for a rider), and packed orders wait in a handover bay until a rider
 * takes them on a trip (see `rider-trips.ts`).
 */
import { z } from "zod";
import { idSchema, listQuerySchema } from "./common";
import type { DeliverySpeed, OrderFulfilment, OrderStatus } from "./orders";
import type { BinRefDto } from "./warehouse";

export const DARK_STORE_STAGES = ["accept", "pick", "handover"] as const;
export type DarkStoreStage = (typeof DARK_STORE_STAGES)[number];
export const DARK_STORE_STAGE_LABELS: Readonly<Record<DarkStoreStage, string>> = {
  accept: "Waiting to be picked",
  pick: "Picking",
  handover: "Waiting for a rider",
};

const MAX_STAGE_MINUTES = 240;
const MAX_LEAD_MINUTES = 720;
const MAX_SLOTS_PER_CALL = 500;
const MAX_PICK_PATH_ORDERS = 12;
const BAY_MAX = 12;

/** Minutes each stage may take before it is late (`online.darkStoreSla`). */
export const darkStoreSlaSchema = z.strictObject({
  /** Placed (or, for a slot, the lead time before it) until picking starts. */
  acceptMinutes: z.int().min(1).max(MAX_STAGE_MINUTES),
  pickMinutes: z.int().min(1).max(MAX_STAGE_MINUTES),
  /** Packed until a rider takes it out. */
  handoverMinutes: z.int().min(1).max(MAX_STAGE_MINUTES),
  /** A slot order's clock starts this long before its expected time, not when it was placed. */
  scheduledLeadMinutes: z.int().min(0).max(MAX_LEAD_MINUTES),
});
export type DarkStoreSla = z.output<typeof darkStoreSlaSchema>;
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

export const darkStoreBranchQuerySchema = z.strictObject({ branchId: idSchema });

export const darkStoreSlotListQuerySchema = listQuerySchema({
  sort: ["bin", "sku"],
  defaultSort: "bin",
  filters: { branchId: idSchema },
});

export const setDarkStoreSlotsBodySchema = z
  .strictObject({
    branchId: idSchema,
    /** `binId` null takes the product out of its slot. */
    slots: z
      .array(z.strictObject({ variantId: idSchema, binId: idSchema.nullable() }))
      .min(1)
      .max(MAX_SLOTS_PER_CALL),
  })
  .refine((body) => new Set(body.slots.map((slot) => slot.variantId)).size === body.slots.length, {
    error: "List each product once",
    path: ["slots"],
  });
export type SetDarkStoreSlotsBody = z.input<typeof setDarkStoreSlotsBodySchema>;

// Order ids separated by commas, e.g. "id1,id2":
// https://regex101.com/?regex=%2C&testString=id1%2Cid2
const COMMA = /,/u;

export const pickPathQuerySchema = z.strictObject({
  /** One order, or several picked together (each into its own tote, A, B, C …). */
  orderIds: z
    .string()
    .transform((value) => [...new Set(value.split(COMMA).map((part) => part.trim()))])
    .pipe(z.array(idSchema).min(1).max(MAX_PICK_PATH_ORDERS)),
});

// A bay label such as "B-03" (letters, digits and dashes, upper case):
// https://regex101.com/?regex=%5E%5BA-Z0-9%5D%5BA-Z0-9-%5D*%24&testString=B-03
const BAY_PATTERN = /^[A-Z0-9][A-Z0-9-]*$/u;

export const setOrderBayBodySchema = z.strictObject({
  /** Where the packed order waits for its rider; null clears it. */
  bay: z
    .string()
    .trim()
    .toUpperCase()
    .max(BAY_MAX)
    .regex(BAY_PATTERN, { error: "Letters, digits and dashes" })
    .nullable(),
});

export interface DarkStoreVariantRef {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
}

export interface DarkStoreSlotDto {
  readonly variant: DarkStoreVariantRef;
  readonly bin: BinRefDto & { readonly sortOrder: number };
  /** Units sold online over the velocity window, in milli-units. */
  readonly soldMilli: number;
  readonly updatedAt: string;
}

/** Fast movers into the bins nearest the start of the walk, one product per bin. */
export interface SlottingSuggestionDto {
  readonly velocityDays: number;
  readonly lines: readonly {
    readonly rank: number;
    readonly variant: DarkStoreVariantRef;
    readonly soldMilli: number;
    readonly currentBin: BinRefDto | null;
    readonly suggestedBin: BinRefDto;
    readonly moves: boolean;
  }[];
  /** Products sold online that found no free bin. */
  readonly unplaced: number;
}

export interface PickPathDto {
  readonly orders: readonly {
    readonly id: string;
    readonly number: string;
    /** The tote the order's goods go into. */
    readonly tote: string;
  }[];
  /** In walking order; the last stop (bin null) holds products without a bin. */
  readonly stops: readonly {
    readonly sequence: number;
    readonly bin: BinRefDto | null;
    readonly lines: readonly {
      readonly orderId: string;
      readonly orderNumber: string;
      readonly tote: string;
      readonly itemId: string;
      readonly variant: DarkStoreVariantRef;
      readonly qtyMilli: number;
      readonly pickedMilli: number | null;
    }[];
  }[];
}

export interface DarkStoreBoardOrderDto {
  readonly id: string;
  readonly number: string;
  readonly status: OrderStatus;
  readonly speed: DeliverySpeed;
  readonly fulfilment: OrderFulfilment;
  readonly placedAt: string;
  readonly stage: DarkStoreStage;
  readonly stageStartedAt: string;
  readonly dueAt: string;
  /** Negative once late. */
  readonly secondsLeft: number;
  readonly late: boolean;
  readonly bay: string | null;
  readonly assignedTo: { readonly id: string; readonly name: string } | null;
  readonly trip: { readonly id: string; readonly number: string } | null;
}

export interface DarkStoreBoardDto {
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly darkStore: boolean;
  readonly sla: DarkStoreSla;
  readonly generatedAt: string;
  /** Most urgent first. */
  readonly orders: readonly DarkStoreBoardOrderDto[];
  /** Today's finished stages: on time and late. */
  readonly today: Readonly<
    Record<DarkStoreStage, { readonly onTime: number; readonly late: number }>
  >;
}
