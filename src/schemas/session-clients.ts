/**
 * The kinds of client a session belongs to. A leaf module (no imports), so the settings
 * catalogue can name them without pulling in the auth schemas (05 §11 route budgets).
 */
export const SESSION_CLIENTS = ["web", "desktop", "mobile"] as const;
export type SessionClient = (typeof SESSION_CLIENTS)[number];
