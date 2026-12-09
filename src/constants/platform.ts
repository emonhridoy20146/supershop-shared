/**
 * Zod-free constants of `schemas/platform.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/platform.ts` re-exports them.
 */
import type { Permission } from "../permissions";
import type { FeatureFlagKey, ImpersonationEndReason, WebhookEvent } from "../schemas/platform";

export const WEBHOOK_DELIVERY_STATUSES = ["pending", "delivered", "failed", "gave_up"] as const;

/** OPS-05: a flag is set for the whole business, with optional branch overrides. */
export const FEATURE_FLAG_SCOPES = ["business", "branch"] as const;

// ---------------------------------------------------------------------------------------------
// INT-05 (task 7.16, D-183): API keys for third-party systems

/**
 * What a key may be granted: permissions a connected system may sensibly use. Never user, role,
 * settings, audit, override, till, payroll or platform permissions. A key's effective rights are
 * its scopes ∩ the current rights of the person who issued it.
 */
export const API_KEY_SCOPES = [
  "branch.view",
  "product.view",
  "product.create",
  "esl.manage",
  "label_scale.sync",
  "shelf_camera.report",
  "signage.play",
  "fiscal_device.report",
  "product.update",
  "category.manage",
  "brand.manage",
  "promotion.view",
  "stock.view",
  "warehouse.view",
  "serial.view",
  "supplier.view",
  "po.view",
  "grn.view",
  "transfer.view",
  "sale.view",
  "customer.view",
  "customer.create",
  "customer.update",
  "order.view",
  "order.manage",
  "courier.view",
  "gift_card.view",
  "ticket.view",
  "ticket.manage",
  "account.view",
  "expense.view",
  "vat.view",
  "report.sales",
  "report.stock",
  "report.purchase",
  "analytics.view",
  "forecast.view",
] as const satisfies readonly Permission[];

/** `ssk_` + 8 lookup characters + `_` + 40 secret characters; only the hash is stored. */
export const API_KEY_PREFIX = "ssk_";

export const API_KEY_PATTERN = /^ssk_[A-Za-z0-9]{8}_[A-Za-z0-9_-]{40}$/;

// ---------------------------------------------------------------------------------------------
// INT-05 (task 7.16, D-183): outbound webhooks

/**
 * The events a webhook can subscribe to (each is the audit action of the same name) and the
 * permission the subscriber needs to receive it.
 */
export const WEBHOOK_EVENT_PERMISSIONS = {
  "sale.completed": "sale.view",
  "sale.voided": "sale.view",
  "sale.returned": "sale.view",
  "order.placed": "order.view",
  "order.confirmed": "order.view",
  "order.packed": "order.view",
  "order.dispatched": "order.view",
  "order.delivered": "order.view",
  "order.cancelled": "order.view",
  "order.returned": "order.view",
  "product.created": "product.view",
  "product.updated": "product.view",
  "product.status_changed": "product.view",
  "variant.created": "product.view",
  "variant.updated": "product.view",
  "variant.status_changed": "product.view",
  "price.changed": "product.view",
  "customer.created": "customer.view",
  "customer.updated": "customer.view",
  "goods_receipt.posted": "grn.view",
  "purchase_order.approved": "po.view",
  "transfer.dispatched": "transfer.view",
  "transfer.received": "transfer.view",
  "adjustment.posted": "stock.view",
  "recall.opened": "product.view",
  "recall.closed": "product.view",
  "ticket.created": "ticket.view",
  "ticket.status_changed": "ticket.view",
} as const satisfies Readonly<Record<string, Permission>>;

export const WEBHOOK_EVENTS = Object.keys(WEBHOOK_EVENT_PERMISSIONS) as [
  WebhookEvent,
  ...WebhookEvent[],
];

export function isWebhookEvent(value: string): value is WebhookEvent {
  return Object.hasOwn(WEBHOOK_EVENT_PERMISSIONS, value);
}

/** Minutes to wait after each failed attempt; after the last one the delivery gives up. */
export const WEBHOOK_RETRY_MINUTES = [1, 5, 15, 60, 180, 360, 720, 1440] as const;

/** This many deliveries giving up in a row switches the endpoint off. */
export const WEBHOOK_DISABLE_AFTER = 5;

export const WEBHOOK_SIGNATURE_HEADER = "x-supershop-signature";

export const WEBHOOK_TIMESTAMP_HEADER = "x-supershop-timestamp";

export const WEBHOOK_EVENT_HEADER = "x-supershop-event";

export const WEBHOOK_DELIVERY_HEADER = "x-supershop-delivery";

// ---------------------------------------------------------------------------------------------
// OPS-05 (task 7.16, D-184): feature flags with per-branch rollout

/**
 * The flags the system knows. `api` flags are enforced by the server (a switched-off feature
 * refuses with `FEATURE_DISABLED` or is left out); `client` flags only hide screens. Every flag
 * starts at its default for the whole business; branches can be switched on or off one by one.
 */
export const FEATURE_FLAG_CATALOGUE = {
  "store.recommendations": {
    label: "Shop recommendations",
    description:
      "Personal 'buy again' and 'for you' sections and 'frequently bought together' in the web shop and app.",
    defaultEnabled: true,
    enforcedBy: "api",
  },
  "store.scheduledOrders": {
    label: "Scheduled (repeat) orders",
    description:
      "Customers may set up new repeat orders from the shop (existing ones keep running).",
    defaultEnabled: true,
    enforcedBy: "api",
  },
  "pos.dynamicBanglaQr": {
    label: "Dynamic Bangla QR at the till",
    description: "The till shows a per-bill Bangla QR when the branch has a QR merchant set up.",
    defaultEnabled: true,
    enforcedBy: "api",
  },
  "web.analyticsWorkspace": {
    label: "Analytics workspace",
    description: "The self-service analytics workspace in the back office.",
    defaultEnabled: true,
    enforcedBy: "client",
  },
  "web.executiveDrilldown": {
    label: "Executive drill-down",
    description:
      "Company → branch → category → SKU → invoice drill-down on the executive dashboard.",
    defaultEnabled: true,
    enforcedBy: "client",
  },
} as const satisfies Readonly<
  Record<
    string,
    {
      readonly label: string;
      readonly description: string;
      readonly defaultEnabled: boolean;
      readonly enforcedBy: "api" | "client";
    }
  >
>;

export const FEATURE_FLAG_KEYS = Object.keys(FEATURE_FLAG_CATALOGUE) as [
  FeatureFlagKey,
  ...FeatureFlagKey[],
];

export function isFeatureFlagKey(value: string): value is FeatureFlagKey {
  return Object.hasOwn(FEATURE_FLAG_CATALOGUE, value);
}

// ---------------------------------------------------------------------------------------------
// OPS-08 (task 7.16, D-184): "view as user" for support

export const IMPERSONATION_END_REASONS = ["stopped", "expired", "signed_out"] as const;

export const IMPERSONATION_END_REASON_LABELS: Readonly<Record<ImpersonationEndReason, string>> = {
  stopped: "Stopped",
  expired: "Time ran out",
  signed_out: "Signed out",
};
