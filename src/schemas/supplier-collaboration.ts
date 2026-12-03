/**
 * Supplier portal, part 3 of task 6.E7 (D-152): cost-change proposals (SUP-17), delivery
 * appointments at the receiving dock (SUP-16) and new-product proposals (SUP-13).
 */
import { z } from "zod";
import { gtinKind } from "../barcode";
import {
  businessDateSchema,
  idSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import { clockTimeSchema, minutesOf } from "./hr";
import type { BranchRefDto, UserRefDto } from "./purchasing";

// SUP-17: cost-change proposals (a supplier-made price list, SRM-11) ---------------------------

export const proposePriceListBodySchema = z
  .strictObject({
    id: idSchema,
    effectiveFrom: businessDateSchema,
    note: nullableTextSchema(500).default(null),
    lines: z
      .array(z.strictObject({ variantId: idSchema, costPaisa: nonNegativePaisaSchema }))
      .min(1)
      .max(500),
  })
  .refine((body) => new Set(body.lines.map((line) => line.variantId)).size === body.lines.length, {
    error: "List each product once",
    path: ["lines"],
  });

export interface PortalPriceListDto {
  readonly id: string;
  readonly effectiveFrom: string;
  readonly status: "draft" | "submitted" | "approved" | "rejected";
  readonly note: string | null;
  readonly proposedBySupplier: boolean;
  readonly decisionNote: string | null;
  readonly decidedAt: string | null;
  readonly createdAt: string;
  readonly lines: readonly {
    readonly sku: string;
    readonly name: string;
    readonly productName: string;
    readonly costPaisa: number;
    readonly previousCostPaisa: number | null;
  }[];
}

// SUP-16: delivery appointments ---------------------------------------------------------------

export const dockConfigSchema = z
  .strictObject({
    /** Suppliers may book delivery slots at this branch. */
    enabled: z.boolean(),
    /** Unloading bays: how many deliveries can be at the dock at once. */
    docks: z.int().min(1).max(20),
    slotMinutes: z.int().min(15).max(240),
    opensAt: clockTimeSchema,
    closesAt: clockTimeSchema,
    /** 0 = Sunday … 6 = Saturday. */
    closedWeekdays: z.array(z.int().min(0).max(6)).max(7),
    /** How far ahead a supplier may book, in days. */
    bookAheadDays: z.int().min(1).max(90),
  })
  .refine((config) => minutesOf(config.closesAt) > minutesOf(config.opensAt), {
    error: "Closing must be after opening",
    path: ["closesAt"],
  });
export type DockConfig = z.infer<typeof dockConfigSchema>;

export const DOCK_APPOINTMENT_STATUSES = [
  "booked",
  "arrived",
  "completed",
  "no_show",
  "cancelled",
] as const;
export type DockAppointmentStatus = (typeof DOCK_APPOINTMENT_STATUSES)[number];

export interface DockSlot {
  readonly startTime: string;
  readonly endTime: string;
  readonly capacity: number;
  readonly booked: number;
  readonly free: number;
}

function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** The weekday (0 = Sunday) of a date. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** The day's slots and how many docks each still has free. */
export function dockSlots(
  config: DockConfig,
  date: string,
  bookings: readonly { readonly startTime: string; readonly endTime: string }[],
): DockSlot[] {
  if (!config.enabled || config.closedWeekdays.includes(weekdayOf(date))) return [];
  const slots: DockSlot[] = [];
  for (
    let start = minutesOf(config.opensAt);
    start + config.slotMinutes <= minutesOf(config.closesAt);
    start += config.slotMinutes
  ) {
    const end = start + config.slotMinutes;
    const booked = bookings.filter(
      (booking) => minutesOf(booking.startTime) < end && minutesOf(booking.endTime) > start,
    ).length;
    slots.push({
      startTime: clock(start),
      endTime: clock(end),
      capacity: config.docks,
      booked,
      free: Math.max(0, config.docks - booked),
    });
  }
  return slots;
}

export const dockSlotsQuerySchema = z.strictObject({
  branchId: idSchema,
  date: businessDateSchema,
});

export const bookDockAppointmentBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  date: businessDateSchema,
  startTime: clockTimeSchema,
  /** Consecutive slots needed to unload (1–4). */
  slots: z.int().min(1).max(4).default(1),
  asnId: idSchema.nullable().default(null),
  purchaseOrderId: idSchema.nullable().default(null),
  vehicleNo: nullableTextSchema(30).default(null),
  driverName: nullableTextSchema(80).default(null),
  driverPhone: nullableTextSchema(20).default(null),
  note: nullableTextSchema(300).default(null),
});

/** Staff book for a supplier too. */
export const staffBookDockAppointmentBodySchema = bookDockAppointmentBodySchema.extend({
  supplierId: idSchema,
});

export const dockAppointmentStatusBodySchema = z.strictObject({
  status: z.enum(["arrived", "completed", "no_show"]),
});

export const dockAppointmentListQuerySchema = listQuerySchema({
  sort: ["startsAt"],
  defaultSort: "startsAt",
  filters: {
    branchId: idSchema.optional(),
    supplierId: idSchema.optional(),
    date: businessDateSchema.optional(),
    status: z.enum(DOCK_APPOINTMENT_STATUSES).optional(),
  },
});

export interface DockAppointmentDto {
  readonly id: string;
  readonly number: string;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: BranchRefDto;
  readonly date: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly status: DockAppointmentStatus;
  readonly asn: { readonly id: string; readonly number: string } | null;
  readonly purchaseOrder: { readonly id: string; readonly number: string | null } | null;
  readonly vehicleNo: string | null;
  readonly driverName: string | null;
  readonly driverPhone: string | null;
  readonly note: string | null;
  readonly cancelReason: string | null;
  readonly createdAt: string;
}

// SUP-13: new-product proposals ---------------------------------------------------------------

export const PRODUCT_PROPOSAL_STATUSES = [
  "submitted",
  "approved",
  "rejected",
  "withdrawn",
] as const;
export type ProductProposalStatus = (typeof PRODUCT_PROPOSAL_STATUSES)[number];

export const createProductProposalBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(160),
  brand: nullableTextSchema(80).default(null),
  /** The pack's GTIN (EAN-13, EAN-8, UPC-A), when it has one. */
  barcode: z
    .string()
    .trim()
    .refine((code) => gtinKind(code) !== null, { error: "Not a valid EAN or UPC barcode" })
    .nullable()
    .default(null),
  supplierSku: nullableTextSchema(40).default(null),
  /** What one pack is, e.g. "500 g pouch", "12 × 250 ml case". */
  packDescription: textSchema(120),
  /** Days from manufacture to expiry, when it expires. */
  shelfLifeDays: z.int().min(1).max(3650).nullable().default(null),
  proposedCostPaisa: positivePaisaSchema,
  proposedMrpPaisa: positivePaisaSchema.nullable().default(null),
  categoryHint: nullableTextSchema(120).default(null),
  description: nullableTextSchema(2000).default(null),
  /** Photos uploaded as `supplier_document` files (JPEG/PNG). */
  imageFileIds: z.array(idSchema).max(6).default([]),
});

export const decideProductProposalBodySchema = z
  .strictObject({
    decision: z.enum(["approve", "reject"]),
    /** The catalog item staff created (or chose) for it; required to approve. */
    variantId: idSchema.nullable().default(null),
    note: nullableTextSchema(500).default(null),
  })
  .refine((body) => body.decision === "reject" || body.variantId !== null, {
    error: "Choose the catalog item it became",
    path: ["variantId"],
  })
  .refine((body) => body.decision === "approve" || body.note !== null, {
    error: "Say why it is rejected",
    path: ["note"],
  });

export const productProposalListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    supplierId: idSchema.optional(),
    status: z.enum(PRODUCT_PROPOSAL_STATUSES).optional(),
  },
});

export interface ProductProposalDto {
  readonly id: string;
  readonly number: string;
  readonly supplier: { readonly id: string; readonly code: string; readonly name: string };
  readonly name: string;
  readonly brand: string | null;
  readonly barcode: string | null;
  readonly supplierSku: string | null;
  readonly packDescription: string;
  readonly shelfLifeDays: number | null;
  readonly proposedCostPaisa: number;
  readonly proposedMrpPaisa: number | null;
  readonly categoryHint: string | null;
  readonly description: string | null;
  readonly imageFileIds: readonly string[];
  readonly status: ProductProposalStatus;
  /** Set when approved: the catalog item. */
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string } | null;
  readonly decisionNote: string | null;
  readonly decidedAt: string | null;
  readonly decidedBy: UserRefDto | null;
  readonly createdAt: string;
}

/** SUP-17: a product the supplier supplies, for choosing cost-proposal lines. */
export interface PortalCatalogItemDto {
  readonly variantId: string;
  readonly sku: string;
  readonly name: string;
  readonly productName: string;
  readonly unitCode: string | null;
  readonly supplierSku: string | null;
  /** The cost in force: the latest approved price list line effective today, else null. */
  readonly currentCostPaisa: number | null;
}

/** SUP-16: a branch taking delivery bookings, with its dock hours. */
export interface DockBranchDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly slotMinutes: number;
  readonly opensAt: string;
  readonly closesAt: string;
  readonly closedWeekdays: readonly number[];
  readonly bookAheadDays: number;
}
