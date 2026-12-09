/**
 * Zod-free constants of `schemas/campaigns.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/campaigns.ts` re-exports them.
 */
import type {
  CampaignMessageHold,
  CampaignPlaceholder,
  CampaignSkipReason,
} from "../schemas/campaigns";
import type { AutomationTrigger } from "../schemas/crm";

/** What a campaign or automation text may use. */
export const CAMPAIGN_PLACEHOLDERS = [
  "name",
  "shop",
  "coupon",
  "points",
  "tier",
  "feedback",
] as const;

const PLACEHOLDER = /\{([a-z_]+)\}/g;

/** Placeholders in the text that are not offered (so a typo is caught before sending). */
export function unknownPlaceholders(text: string): string[] {
  const offered = new Set<string>(CAMPAIGN_PLACEHOLDERS);
  return [...text.matchAll(PLACEHOLDER)].flatMap((match) =>
    match[1] && !offered.has(match[1]) ? [match[1]] : [],
  );
}

/** The text as one customer receives it. */
export function renderCampaignText(
  text: string,
  values: Readonly<Partial<Record<CampaignPlaceholder, string>>>,
): string {
  return text
    .replace(PLACEHOLDER, (_, name: string) => values[name as CampaignPlaceholder] ?? "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export const CAMPAIGN_ACTIONS = ["launch", "pause", "resume", "cancel"] as const;

/** Per recipient. Stored values: add new ones, never rename one. */
export const CAMPAIGN_MESSAGE_STATUSES = ["queued", "sent", "failed", "skipped"] as const;

export const CAMPAIGN_SKIP_REASONS = [
  "no_consent",
  "no_address",
  "not_set_up",
  "inactive_customer",
  "cancelled",
  /** NTF-06 (D-212): the number is on the do-not-call list. */
  "do_not_call",
] as const;

export const CAMPAIGN_SKIP_REASON_LABELS: Readonly<Record<CampaignSkipReason, string>> = {
  no_consent: "No marketing consent on this channel",
  no_address: "No phone, e-mail or app on file",
  not_set_up: "Channel not set up",
  inactive_customer: "Customer deactivated",
  cancelled: "Campaign cancelled",
  do_not_call: "Number on the do-not-call list",
};

export const CAMPAIGN_MESSAGE_HOLDS = ["window", "daily_cap"] as const;

export const CAMPAIGN_MESSAGE_HOLD_LABELS: Readonly<Record<CampaignMessageHold, string>> = {
  window: "Waiting for the send window",
  daily_cap: "Waiting: one promotional message a day",
};

// Automations (MKT-04) ---------------------------------------------------------------------------

/** Which triggers use `days` / `hours`, and their meaning. */
export const AUTOMATION_TIMING: Readonly<
  Record<AutomationTrigger, { readonly unit: "days" | "hours" | null; readonly hint: string }>
> = {
  birthday: { unit: null, hint: "On the customer's birthday" },
  first_purchase: { unit: null, hint: "The day after the first purchase (welcome)" },
  after_purchase: { unit: "days", hint: "This many days after each purchase" },
  lapsed: { unit: "days", hint: "When the last purchase is this many days old (win-back)" },
  tier_changed: { unit: null, hint: "When the customer moves to another tier" },
  points_expiring: { unit: "days", hint: "This many days before points expire" },
  cart_abandoned: { unit: "hours", hint: "When an online cart has been left this many hours" },
};
