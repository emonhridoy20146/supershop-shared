/**
 * Platform (INT-05, 06, 09, OPS-05, 08, CAT-17, phase 7): the stored values of the API key,
 * webhook, feature flag, impersonation, ESL and planogram tables. Request and response schemas are
 * added by task 7.16 (D-183). Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import type { Permission } from "../permissions";
import { idSchema, listQuerySchema, textSchema } from "./common";

export const WEBHOOK_DELIVERY_STATUSES = ["pending", "delivered", "failed", "gave_up"] as const;
export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

/** OPS-05: a flag is set for the whole business, with optional branch overrides. */
export const FEATURE_FLAG_SCOPES = ["business", "branch"] as const;
export type FeatureFlagScope = (typeof FEATURE_FLAG_SCOPES)[number];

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
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

/** `ssk_` + 8 lookup characters + `_` + 40 secret characters; only the hash is stored. */
export const API_KEY_PREFIX = "ssk_";
export const API_KEY_PATTERN = /^ssk_[A-Za-z0-9]{8}_[A-Za-z0-9_-]{40}$/;

const MAX_KEY_NAME = 80;
const MAX_REASON = 300;
const MAX_KEY_DAYS = 730;

export const createApiKeyBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(MAX_KEY_NAME),
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1).max(API_KEY_SCOPES.length),
  /** Branches the key may act in; null = every branch the issuer may act in. */
  branchIds: z.array(idSchema).min(1).max(500).nullable().default(null),
  /** Days until the key stops working (1–730); null = no expiry (not recommended). */
  expiresInDays: z.number().int().min(1).max(MAX_KEY_DAYS).nullable().default(null),
  /** Network addresses the key may be used from (exact IPs); empty = anywhere. */
  allowedIps: z
    .array(z.union([z.ipv4(), z.ipv6()]))
    .max(50)
    .default([]),
});

export const revokeApiKeyBodySchema = z.strictObject({ reason: textSchema(MAX_REASON) });

export const apiKeyListQuerySchema = listQuerySchema({
  sort: ["createdAt", "name", "lastUsedAt"],
  defaultSort: "-createdAt",
  filters: { status: z.enum(["active", "revoked", "expired", "all"]).default("active") },
});

export interface ApiKeyDto {
  readonly id: string;
  readonly name: string;
  /** `ssk_AbCd1234_…`: enough to recognise the key, never enough to use it. */
  readonly displayPrefix: string;
  readonly scopes: readonly ApiKeyScope[];
  readonly branches: readonly { readonly id: string; readonly name: string }[] | null;
  readonly allowedIps: readonly string[];
  readonly status: "active" | "revoked" | "expired";
  readonly expiresAt: string | null;
  readonly lastUsedAt: string | null;
  readonly lastUsedIp: string | null;
  readonly createdBy: { readonly id: string; readonly name: string };
  readonly createdAt: string;
  readonly revokedBy: { readonly id: string; readonly name: string } | null;
  readonly revokedAt: string | null;
  readonly revokeReason: string | null;
}

/** Returned once, when the key is issued. */
export interface IssuedApiKeyDto extends ApiKeyDto {
  readonly key: string;
}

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
export type WebhookEvent = keyof typeof WEBHOOK_EVENT_PERMISSIONS;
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

const MAX_URL = 500;

const webhookShape = {
  name: textSchema(MAX_KEY_NAME),
  url: z.url({ protocol: /^https?$/, error: "Enter the full https:// address" }).max(MAX_URL),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(WEBHOOK_EVENTS.length),
  /** Only events of these branches (events without a branch, e.g. products, always go). */
  branchIds: z.array(idSchema).min(1).max(500).nullable(),
  isActive: z.boolean(),
};

export const createWebhookBodySchema = z.strictObject({
  id: idSchema,
  ...webhookShape,
  branchIds: webhookShape.branchIds.default(null),
  isActive: webhookShape.isActive.default(true),
});
export const updateWebhookBodySchema = z.strictObject(webhookShape).partial();

export const webhookListQuerySchema = listQuerySchema({
  sort: ["createdAt", "name"],
  defaultSort: "-createdAt",
  filters: { status: z.enum(["active", "inactive", "all"]).default("all") },
});

export const webhookDeliveryListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(WEBHOOK_DELIVERY_STATUSES).optional(),
    event: z.enum(WEBHOOK_EVENTS).optional(),
  },
});

export interface WebhookDto {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly events: readonly WebhookEvent[];
  readonly branches: readonly { readonly id: string; readonly name: string }[] | null;
  readonly isActive: boolean;
  /** Why the system switched it off (deliveries kept failing), if it did. */
  readonly disabledReason: string | null;
  readonly failureStreak: number;
  readonly secretRotatedAt: string;
  readonly lastDeliveryAt: string | null;
  readonly pending: number;
  readonly createdBy: { readonly id: string; readonly name: string };
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Returned when the endpoint is created or its secret rotated: the signing secret, once. */
export interface WebhookWithSecretDto extends WebhookDto {
  readonly secret: string;
}

export interface WebhookDeliveryDto {
  readonly id: string;
  readonly event: WebhookEvent | "ping";
  readonly status: WebhookDeliveryStatus;
  readonly attempts: number;
  readonly nextAttemptAt: string | null;
  readonly lastStatusCode: number | null;
  readonly lastError: string | null;
  readonly lastDurationMs: number | null;
  readonly deliveredAt: string | null;
  readonly createdAt: string;
  readonly payload: unknown;
}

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
export type FeatureFlagKey = keyof typeof FEATURE_FLAG_CATALOGUE;
export const FEATURE_FLAG_KEYS = Object.keys(FEATURE_FLAG_CATALOGUE) as [
  FeatureFlagKey,
  ...FeatureFlagKey[],
];
export function isFeatureFlagKey(value: string): value is FeatureFlagKey {
  return Object.hasOwn(FEATURE_FLAG_CATALOGUE, value);
}

export const featureFlagKeyParamSchema = z.strictObject({ key: z.enum(FEATURE_FLAG_KEYS) });

/** Replaces the flag's business-wide state and its whole list of branch exceptions. */
export const setFeatureFlagBodySchema = z
  .strictObject({
    enabled: z.boolean(),
    branches: z
      .array(z.strictObject({ branchId: idSchema, enabled: z.boolean() }))
      .max(500)
      .default([]),
    note: textSchema(MAX_REASON),
  })
  .refine(
    (body) => new Set(body.branches.map((branch) => branch.branchId)).size === body.branches.length,
    { error: "List each branch once", path: ["branches"] },
  );

export interface FeatureFlagDto {
  readonly key: FeatureFlagKey;
  readonly label: string;
  readonly description: string;
  readonly enforcedBy: "api" | "client";
  readonly defaultEnabled: boolean;
  /** Business-wide state (the default until someone sets it). */
  readonly enabled: boolean;
  readonly branches: readonly {
    readonly branch: { readonly id: string; readonly name: string };
    readonly enabled: boolean;
  }[];
  readonly updatedBy: { readonly id: string; readonly name: string } | null;
  readonly updatedAt: string | null;
}

/** Every flag's state for one branch (or business-wide): `GET /feature-flags/effective`. */
export type EffectiveFeatureFlagsDto = Readonly<Record<FeatureFlagKey, boolean>>;

export const effectiveFlagsQuerySchema = z.strictObject({ branchId: idSchema.optional() });

// ---------------------------------------------------------------------------------------------
// OPS-08 (task 7.16, D-184): "view as user" for support

export const IMPERSONATION_END_REASONS = ["stopped", "expired", "signed_out"] as const;
export type ImpersonationEndReason = (typeof IMPERSONATION_END_REASONS)[number];
export const IMPERSONATION_END_REASON_LABELS: Readonly<Record<ImpersonationEndReason, string>> = {
  stopped: "Stopped",
  expired: "Time ran out",
  signed_out: "Signed out",
};

const MIN_IMPERSONATION_MINUTES = 5;
const MAX_IMPERSONATION_MINUTES = 60;
const DEFAULT_IMPERSONATION_MINUTES = 30;
const MIN_IMPERSONATION_REASON = 10;

export const startImpersonationBodySchema = z.strictObject({
  userId: idSchema,
  /** Why (the support case): kept in the audit log and shown to the user. */
  reason: textSchema(MAX_REASON, MIN_IMPERSONATION_REASON),
  minutes: z
    .int()
    .min(MIN_IMPERSONATION_MINUTES)
    .max(MAX_IMPERSONATION_MINUTES)
    .default(DEFAULT_IMPERSONATION_MINUTES),
});

export const impersonationListQuerySchema = listQuerySchema({
  sort: ["startedAt"],
  defaultSort: "-startedAt",
  filters: {
    impersonatorId: idSchema.optional(),
    targetUserId: idSchema.optional(),
    active: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  },
});

export interface ImpersonationDto {
  readonly id: string;
  readonly impersonator: { readonly id: string; readonly name: string };
  readonly target: { readonly id: string; readonly name: string };
  readonly reason: string;
  readonly startedAt: string;
  readonly endsAt: string;
  readonly endedAt: string | null;
  readonly endReason: ImpersonationEndReason | null;
  readonly active: boolean;
}
