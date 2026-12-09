/**
 * Platform (INT-05, 06, 09, OPS-05, 08, CAT-17, phase 7): the stored values of the API key,
 * webhook, feature flag, impersonation, ESL and planogram tables. Request and response schemas are
 * added by task 7.16 (D-183). Stored values: add new ones, never rename one.
 */
import { z } from "zod";

import { idSchema, listQuerySchema, textSchema } from "./common";
import {
  API_KEY_SCOPES,
  FEATURE_FLAG_KEYS,
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_EVENTS,
  type FEATURE_FLAG_CATALOGUE,
  type FEATURE_FLAG_SCOPES,
  type IMPERSONATION_END_REASONS,
  type WEBHOOK_EVENT_PERMISSIONS,
} from "../constants/platform";
export {
  API_KEY_PATTERN,
  API_KEY_PREFIX,
  API_KEY_SCOPES,
  FEATURE_FLAG_CATALOGUE,
  FEATURE_FLAG_KEYS,
  FEATURE_FLAG_SCOPES,
  IMPERSONATION_END_REASONS,
  IMPERSONATION_END_REASON_LABELS,
  WEBHOOK_DELIVERY_HEADER,
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_DISABLE_AFTER,
  WEBHOOK_EVENTS,
  WEBHOOK_EVENT_HEADER,
  WEBHOOK_EVENT_PERMISSIONS,
  WEBHOOK_RETRY_MINUTES,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_TIMESTAMP_HEADER,
  isFeatureFlagKey,
  isWebhookEvent,
} from "../constants/platform";
export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];
export type FeatureFlagScope = (typeof FEATURE_FLAG_SCOPES)[number];
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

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
export type WebhookEvent = keyof typeof WEBHOOK_EVENT_PERMISSIONS;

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
export type FeatureFlagKey = keyof typeof FEATURE_FLAG_CATALOGUE;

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
export type ImpersonationEndReason = (typeof IMPERSONATION_END_REASONS)[number];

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
