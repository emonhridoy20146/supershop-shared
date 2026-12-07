/**
 * CRM and marketing (MKT-01…11, CUS-07, phase 7): the stored values of the tier, segment,
 * campaign, referral, feedback and consent tables. Request and response schemas are added by
 * task 7.6. Stored values: add new ones, never rename one.
 */

/** CUS-07: consent is given or withdrawn per purpose, with an immutable log. */
export const CONSENT_PURPOSES = ["fulfilment", "marketing", "profiling", "loyalty"] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];
export const CONSENT_PURPOSE_LABELS: Readonly<Record<ConsentPurpose, string>> = {
  fulfilment: "Order and delivery messages",
  marketing: "Offers and campaigns",
  profiling: "Personalised recommendations",
  loyalty: "Loyalty programme",
};
export const CONSENT_ACTIONS = ["grant", "withdraw"] as const;
export type ConsentAction = (typeof CONSENT_ACTIONS)[number];

/** MKT-03/04 */
export const CAMPAIGN_KINDS = ["one_off", "automation"] as const;
export type CampaignKind = (typeof CAMPAIGN_KINDS)[number];
export const CAMPAIGN_STATUSES = [
  "draft",
  "scheduled",
  "sending",
  "active",
  "paused",
  "completed",
  "cancelled",
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
export const CAMPAIGN_STATUS_LABELS: Readonly<Record<CampaignStatus, string>> = {
  draft: "Draft",
  scheduled: "Scheduled",
  sending: "Sending",
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** MKT-04: events that start an automation. */
export const AUTOMATION_TRIGGERS = [
  "birthday",
  "first_purchase",
  "after_purchase",
  "lapsed",
  "tier_changed",
  "points_expiring",
  "cart_abandoned",
] as const;
export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number];
export const AUTOMATION_TRIGGER_LABELS: Readonly<Record<AutomationTrigger, string>> = {
  birthday: "Customer's birthday",
  first_purchase: "First purchase",
  after_purchase: "Days after a purchase",
  lapsed: "No purchase for a number of days",
  tier_changed: "Tier changed",
  points_expiring: "Points about to expire",
  cart_abandoned: "Online cart left unpaid",
};

/** MKT-07 */
export const REFERRAL_STATUSES = ["pending", "qualified", "rewarded", "cancelled"] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

/** MKT-08 */
export const FEEDBACK_KINDS = ["nps", "rating", "comment"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const FEEDBACK_SOURCES = ["sms_link", "receipt_qr", "storefront", "staff"] as const;
export type FeedbackSource = (typeof FEEDBACK_SOURCES)[number];
