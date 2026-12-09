/**
 * Zod-free constants of `schemas/jobs.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/jobs.ts` re-exports them.
 */
/**
 * Background jobs (OPS-01, ADM-06; phase 4): a pg-boss queue worked by the worker process. Each
 * run is logged in `job_runs`; a job that fails all its retries lands in the dead-letter list.
 */

export const JOB_NAMES = [
  "price-changes",
  "partition-maintenance",
  "audit-verification",
  "integrity-check",
  "system-health-watch",
  "credit-overdue",
  "points-expiry",
  "recurring-expenses",
  "stock-alerts",
  "reorder-alerts",
  "markdown-alerts",
  "pos-signals",
  "vat-input-credit",
  "owner-daily-sms",
  "credit-activity-sms",
  "credit-monthly-statements",
  "credit-month-invoices",
  "credit-due-reminders",
  "data-retention",
  "partition-archive",
  // CRD-20 (D-202)
  "credit-auto-debit",
  // FIN-15 (D-205)
  "loyalty-liability",
  "order-delays",
  "order-guideline-timers",
  "dark-store-sla",
  "replenishment-auto",
  "count-plans",
  "rebate-accruals",
  "supplier-document-expiry",
  "compliance-renewals",
  "cold-chain-watch",
  "approval-escalation",
  "task-generation",
  "tier-evaluation",
  "segment-refresh",
  "campaign-dispatch",
  "automation-run",
  "referral-qualify",
  "gift-card-expiry",
  "payment-intent-expiry",
  "payment-refunds",
  "courier-tracking",
  "scheduled-orders",
  "product-affinity",
  "rider-location-purge",
  "quote-expiry",
  "fact-refresh",
  "analytics-emails",
  "demand-forecast",
  "assortment-classes",
  "kpi-alerts",
  "ticket-sla",
  "service-deadlines",
  "webhook-deliver",
  "edi-deliver",
  "address-geocode",
  "esl-refresh",
  "label-scale-check",
  "shelf-camera-check",
  "signage-check",
  "investor-rent",
  "fiscal-submit",
  "breach-deadlines",
] as const;

// ---------------------------------------------------------------------------------------------
// PRC-09: near-expiry markdowns

/** The markdown suggested for a batch with this many days left (0 when none is due). */
export function markdownPercentFor(daysLeft: number, nearExpiryDays: number): number {
  if (daysLeft < 0 || daysLeft > nearExpiryDays) return 0;
  if (daysLeft <= 3) return 50;
  if (daysLeft <= 7) return 30;
  if (daysLeft <= 14) return 20;
  return 10;
}
