/**
 * Scheduled and recurring orders (ONL-17, task 7.10, D-172): a customer's basket placed by the
 * shop on a future date, once or every week, two weeks or month. Each run places an ordinary
 * online order (source `schedule`) at the day's prices and stock.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  positiveMilliQtySchema,
  textSchema,
} from "./common";
import {
  ORDER_FULFILMENTS,
  ORDER_PAYMENT_METHODS,
  SUBSTITUTION_PREFERENCES,
  type OrderFulfilment,
  type OrderPaymentMethod,
  type SubstitutionPreference,
} from "./orders";
import { storeAddressSchema, type StoreAddress } from "./store";

const NAME_MAX = 60;
const NOTE_MAX = 300;
const MAX_LINES = 50;

export const ORDER_SCHEDULE_FREQUENCIES = ["once", "weekly", "fortnightly", "monthly"] as const;
export type OrderScheduleFrequency = (typeof ORDER_SCHEDULE_FREQUENCIES)[number];
export const ORDER_SCHEDULE_FREQUENCY_LABELS: Readonly<Record<OrderScheduleFrequency, string>> = {
  once: "Once",
  weekly: "Every week",
  fortnightly: "Every two weeks",
  monthly: "Every month",
};

export const ORDER_SCHEDULE_STATUSES = ["active", "paused", "ended", "cancelled"] as const;
export type OrderScheduleStatus = (typeof ORDER_SCHEDULE_STATUSES)[number];
export const ORDER_SCHEDULE_STATUS_LABELS: Readonly<Record<OrderScheduleStatus, string>> = {
  active: "Active",
  paused: "Paused",
  ended: "Ended",
  cancelled: "Cancelled",
};

export const ORDER_SCHEDULE_RUN_OUTCOMES = ["placed", "partial", "failed", "skipped"] as const;
export type OrderScheduleRunOutcome = (typeof ORDER_SCHEDULE_RUN_OUTCOMES)[number];
export const ORDER_SCHEDULE_RUN_OUTCOME_LABELS: Readonly<Record<OrderScheduleRunOutcome, string>> =
  {
    placed: "Order placed",
    partial: "Placed without some products",
    failed: "Could not be placed",
    skipped: "Skipped",
  };

const scheduleLinesSchema = z
  .array(
    z.strictObject({
      variantId: idSchema,
      qtyMilli: positiveMilliQtySchema,
      substitution: z.enum(SUBSTITUTION_PREFERENCES).optional(),
    }),
  )
  .min(1)
  .max(MAX_LINES)
  .refine((lines) => new Set(lines.map((line) => line.variantId)).size === lines.length, {
    error: "A product is listed twice",
  });

const scheduleShape = {
  name: textSchema(NAME_MAX),
  fulfilment: z.enum(ORDER_FULFILMENTS),
  address: storeAddressSchema.nullable().default(null),
  /** A weekly delivery slot of the branch; used on run days that fall on its weekday. */
  slotId: idSchema.nullable().default(null),
  paymentMethod: z.enum(ORDER_PAYMENT_METHODS).default("cod"),
  substitutionPreference: z.enum(SUBSTITUTION_PREFERENCES).default("call_me"),
  note: textSchema(NOTE_MAX).nullable().default(null),
  frequency: z.enum(ORDER_SCHEDULE_FREQUENCIES),
  /** The last day it may run (inclusive); null = until stopped. */
  endsOn: businessDateSchema.nullable().default(null),
  lines: scheduleLinesSchema,
};

const needsAddress = (body: { fulfilment?: OrderFulfilment; address?: unknown }) =>
  body.fulfilment === undefined || body.fulfilment === "pickup" || body.address != null;
const ADDRESS_ERROR = { error: "Delivery needs an address", path: ["address"] };

export const createOrderScheduleBodySchema = z
  .strictObject({
    id: idSchema,
    branchId: idSchema,
    /** The first day an order is placed (tomorrow at the earliest). */
    firstDate: businessDateSchema,
    ...scheduleShape,
  })
  .refine(needsAddress, ADDRESS_ERROR)
  .refine((body) => body.endsOn === null || body.endsOn >= body.firstDate, {
    error: "The end is before the first order",
    path: ["endsOn"],
  });

export const updateOrderScheduleBodySchema = z
  .strictObject({
    name: scheduleShape.name.optional(),
    fulfilment: scheduleShape.fulfilment.optional(),
    address: storeAddressSchema.nullable().optional(),
    slotId: idSchema.nullable().optional(),
    paymentMethod: z.enum(ORDER_PAYMENT_METHODS).optional(),
    substitutionPreference: z.enum(SUBSTITUTION_PREFERENCES).optional(),
    note: textSchema(NOTE_MAX).nullable().optional(),
    frequency: scheduleShape.frequency.optional(),
    endsOn: businessDateSchema.nullable().optional(),
    /** Move the next run (tomorrow at the earliest). */
    nextRunOn: businessDateSchema.optional(),
    lines: scheduleLinesSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" });

export const orderScheduleListQuerySchema = listQuerySchema({
  sort: ["nextRunOn", "createdAt"],
  defaultSort: "nextRunOn",
  filters: {
    branchId: idSchema.optional(),
    customerId: idSchema.optional(),
    status: z.enum(ORDER_SCHEDULE_STATUSES).optional(),
    frequency: z.enum(ORDER_SCHEDULE_FREQUENCIES).optional(),
  },
});

export interface OrderScheduleRunDto {
  readonly runOn: string;
  readonly outcome: OrderScheduleRunOutcome;
  readonly order: { readonly id: string; readonly number: string } | null;
  readonly message: string | null;
  readonly at: string;
}

export interface OrderScheduleDto {
  readonly id: string;
  readonly name: string;
  readonly customer: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly fulfilment: OrderFulfilment;
  readonly address: StoreAddress | null;
  readonly slot: {
    readonly id: string;
    readonly weekday: number;
    readonly startTime: string;
    readonly endTime: string;
  } | null;
  readonly paymentMethod: OrderPaymentMethod;
  readonly substitutionPreference: SubstitutionPreference;
  readonly note: string | null;
  readonly frequency: OrderScheduleFrequency;
  readonly status: OrderScheduleStatus;
  readonly nextRunOn: string | null;
  readonly endsOn: string | null;
  readonly skipNext: boolean;
  readonly lines: readonly {
    readonly variantId: string;
    readonly name: string;
    readonly sku: string;
    readonly qtyMilli: number;
    readonly substitution: SubstitutionPreference | null;
  }[];
  /** The latest runs, newest first (at most 10). */
  readonly runs: readonly OrderScheduleRunDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}
