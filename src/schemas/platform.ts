/**
 * Platform (INT-05, 06, 09, OPS-05, 08, CAT-17, phase 7): the stored values of the API key,
 * webhook, feature flag, impersonation, ESL and planogram tables. Request and response schemas are
 * added by task 7.16. Stored values: add new ones, never rename one.
 */

export const WEBHOOK_DELIVERY_STATUSES = ["pending", "delivered", "failed", "gave_up"] as const;
export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

/** OPS-05: a flag is set for the whole business, with optional branch overrides. */
export const FEATURE_FLAG_SCOPES = ["business", "branch"] as const;
export type FeatureFlagScope = (typeof FEATURE_FLAG_SCOPES)[number];
