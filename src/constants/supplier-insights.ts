/**
 * Zod-free constants of `schemas/supplier-insights.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/supplier-insights.ts` re-exports them.
 */
/** Longest sell-through period (a quarter). */
export const PORTAL_SELL_THROUGH_MAX_DAYS = 92;

/** Default sell-through period when none is asked for: the last four weeks. */
export const PORTAL_SELL_THROUGH_DEFAULT_DAYS = 28;

/** Longest promotion-results or scorecard period (a year). */
export const PORTAL_INSIGHT_MAX_DAYS = 366;

/** Forecast days a supplier may see ahead (the forecast's own horizon is at most this). */
export const PORTAL_FORECAST_MAX_DAYS = 28;

export const PORTAL_FORECAST_DEFAULT_DAYS = 14;
