/**
 * Zod-free constants of `schemas/orders.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/orders.ts` re-exports them.
 */
import type {
  DeliveryProofMode,
  DeliverySpeed,
  OrderReturnReason,
  OrderSource,
  OrderStatus,
  SubstitutionPreference,
} from "../schemas/orders";

/** ONL-05: the order's life. */
export const ORDER_STATUSES = [
  "placed",
  "confirmed",
  "picking",
  "packed",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "returned",
] as const;

export const ORDER_STATUS_LABELS: Readonly<Record<OrderStatus, string>> = {
  placed: "Placed",
  confirmed: "Confirmed",
  picking: "Picking",
  packed: "Packed",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

/**
 * The moves the workflow allows (ONL-05). A pickup order goes from packed to delivered. Packing
 * makes the sale (ONL-07), so from then on the order is returned, not cancelled (D-122).
 */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  placed: ["confirmed", "cancelled"],
  confirmed: ["picking", "cancelled"],
  picking: ["packed", "cancelled"],
  packed: ["out_for_delivery", "delivered", "returned"],
  out_for_delivery: ["delivered", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

export function canMoveOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/** ONL-02 */
/** `courier`: out of the delivery zones, shipped by a courier (ONL-18, D-171). */
export const ORDER_FULFILMENTS = ["delivery", "pickup", "courier"] as const;

/** ONL-25: where the order came from; phone, WhatsApp and Facebook orders are keyed by staff. */
/** `schedule`: placed by a customer's scheduled or recurring order (ONL-17, D-172). */
export const ORDER_SOURCES = ["web", "app", "phone", "whatsapp", "facebook", "schedule"] as const;

export const ORDER_SOURCE_LABELS: Readonly<Record<OrderSource, string>> = {
  web: "Website",
  app: "App",
  phone: "Phone",
  whatsapp: "WhatsApp",
  facebook: "Facebook",
  schedule: "Scheduled order",
};

/**
 * ONL-02, ONL-11, ONL-14: cash on delivery, on the customer's approved credit account, or paid
 * online at checkout through a gateway (D-170).
 */
export const ORDER_PAYMENT_METHODS = ["cod", "credit", "online"] as const;

/** ONL-06: what happened to a line when it was picked. */
export const ORDER_ITEM_STATUSES = [
  "pending",
  "picked",
  "short",
  "substituted",
  "removed",
] as const;

/**
 * ONL-19: what the customer wants when a product is out at picking — the shop calls first, sends
 * a similar product, or leaves it out. Chosen for the order, and for any line differently.
 */
export const SUBSTITUTION_PREFERENCES = ["call_me", "send_similar", "skip"] as const;

export const SUBSTITUTION_PREFERENCE_LABELS: Readonly<Record<SubstitutionPreference, string>> = {
  call_me: "Call me first",
  send_similar: "Send something similar",
  skip: "Leave it out",
};

/**
 * ONL-21: how fast a delivery comes — in a chosen slot, express (within the zone's minutes, for a
 * surcharge, where the zone offers it) or next day (any time tomorrow).
 */
export const DELIVERY_SPEEDS = ["scheduled", "express", "next_day"] as const;

export const DELIVERY_SPEED_LABELS: Readonly<Record<DeliverySpeed, string>> = {
  scheduled: "In a time slot",
  express: "Express",
  next_day: "Next day",
};

/** ONL-31: why goods come back from the door (all or part of an order). */
export const ORDER_RETURN_REASONS = [
  "customer_refused",
  "not_at_home",
  "damaged",
  "wrong_item",
  "quality",
  "expired",
  "late",
  "address_wrong",
  "other",
] as const;

export const ORDER_RETURN_REASON_LABELS: Readonly<Record<OrderReturnReason, string>> = {
  customer_refused: "Customer refused",
  not_at_home: "Customer not at home",
  damaged: "Damaged",
  wrong_item: "Wrong item",
  quality: "Quality problem",
  expired: "Expired or near expiry",
  late: "Delivered too late",
  address_wrong: "Wrong address",
  other: "Other",
};

/** ONL-13 */
export const BANNER_PLACEMENTS = ["store_home", "customer_display"] as const;

/** Weekday of a delivery slot: 0 = Sunday … 6 = Saturday. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export const WEEKDAY_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

// ---------------------------------------------------------------------------------------------
// The staff side (ONL-05…10, 12; task 5.5)

/** Board filter: one status, or every order still being worked on. */
export const ORDER_BOARD_FILTERS = [...ORDER_STATUSES, "open"] as const;

/** Statuses still to be worked on. */
export const OPEN_ORDER_STATUSES = [
  "placed",
  "confirmed",
  "picking",
  "packed",
  "out_for_delivery",
] as const;

/** ONL-15 (D-172): how a delivery is proven at the door (setting `online.deliveryProof`). */
export const DELIVERY_PROOF_MODES = ["none", "otp", "photo", "otp_or_photo"] as const;

export const DELIVERY_PROOF_MODE_LABELS: Readonly<Record<DeliveryProofMode, string>> = {
  none: "No proof",
  otp: "Customer's code",
  photo: "Photo of the handover",
  otp_or_photo: "Customer's code or a photo",
};

export const DELIVERY_PROOF_TYPES = ["otp", "photo"] as const;

/**
 * ONL-33 (Digital Commerce Guidelines): the most that may be taken in advance for an order whose
 * goods are not ready to deliver — `capBp` of the price, rounded down to the paisa.
 */
export function maxAdvanceNotReadyPaisa(totalPaisa: number, capBp: number): number {
  if (totalPaisa <= 0 || capBp <= 0) return 0;
  return Number((BigInt(totalPaisa) * BigInt(Math.min(capBp, 10_000))) / 10_000n);
}

/** ONL-33: the guideline deadlines of an order placed at `placedAt`. */
export function commerceDeadlines(
  placedAt: Date,
  rules: { handoverHours: number; deliveryDays: number },
): { handoverBy: Date; deliverBy: Date } {
  return {
    handoverBy: new Date(placedAt.getTime() + rules.handoverHours * 3_600_000),
    deliverBy: new Date(placedAt.getTime() + rules.deliveryDays * 86_400_000),
  };
}
