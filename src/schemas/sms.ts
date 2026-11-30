/**
 * SMS (NTF-01, NTF-02, NTF-04; phase 5): one gateway behind an adapter, templates, a log with
 * status and cost, and a monthly budget. Stored values: add new ones, never rename one.
 */

export const SMS_STATUSES = ["queued", "sent", "delivered", "failed", "skipped"] as const;
export type SmsStatus = (typeof SMS_STATUSES)[number];

/** Transactional messages are always sent within the budget; marketing needs consent. */
export const SMS_PURPOSES = ["otp", "transactional", "marketing"] as const;
export type SmsPurpose = (typeof SMS_PURPOSES)[number];
