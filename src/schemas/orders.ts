/**
 * Online orders (ONL-01…13, phase 5): delivery zones and slots, carts, orders and their items and
 * events, storefront banners. Stored values: add new ones, never rename one.
 */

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
export type OrderStatus = (typeof ORDER_STATUSES)[number];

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

/** The moves the workflow allows (ONL-05); a pickup order goes from packed to delivered. */
export const ORDER_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  placed: ["confirmed", "cancelled"],
  confirmed: ["picking", "cancelled"],
  picking: ["packed", "cancelled"],
  packed: ["out_for_delivery", "delivered", "cancelled"],
  out_for_delivery: ["delivered", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

export function canMoveOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/** ONL-02 */
export const ORDER_FULFILMENTS = ["delivery", "pickup"] as const;
export type OrderFulfilment = (typeof ORDER_FULFILMENTS)[number];

/** ONL-25: where the order came from; phone, WhatsApp and Facebook orders are keyed by staff. */
export const ORDER_SOURCES = ["web", "app", "phone", "whatsapp", "facebook"] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export const ORDER_SOURCE_LABELS: Readonly<Record<OrderSource, string>> = {
  web: "Website",
  app: "App",
  phone: "Phone",
  whatsapp: "WhatsApp",
  facebook: "Facebook",
};

/** ONL-02, ONL-11: cash on delivery, or on the customer's approved credit account. */
export const ORDER_PAYMENT_METHODS = ["cod", "credit"] as const;
export type OrderPaymentMethod = (typeof ORDER_PAYMENT_METHODS)[number];

/** ONL-06: what happened to a line when it was picked. */
export const ORDER_ITEM_STATUSES = [
  "pending",
  "picked",
  "short",
  "substituted",
  "removed",
] as const;
export type OrderItemStatus = (typeof ORDER_ITEM_STATUSES)[number];

/** ONL-13 */
export const BANNER_PLACEMENTS = ["store_home", "customer_display"] as const;
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number];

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
