/**
 * Zod-free constants of `schemas/privacy.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/privacy.ts` re-exports them.
 */
import type { ConsentAction, ConsentPurpose } from "../schemas/crm";
import type { ConsentKeyword, GuardianRelationship } from "../schemas/privacy";

export const GUARDIAN_RELATIONSHIPS = ["mother", "father", "legal_guardian", "other"] as const;

export const GUARDIAN_RELATIONSHIP_LABELS: Readonly<Record<GuardianRelationship, string>> = {
  mother: "Mother",
  father: "Father",
  legal_guardian: "Legal guardian",
  other: "Other guardian",
};

/** Whole years between a `YYYY-MM-DD` birth date and `today` (a 29 Feb birthday turns on 1 Mar). */
export function ageOn(birthDate: string, today: string): number {
  const [by = 0, bm = 0, bd = 0] = birthDate.split("-").map(Number);
  const [ty = 0, tm = 0, td = 0] = today.split("-").map(Number);
  const hadBirthday = tm > bm || (tm === bm && td >= bd);
  return ty - by - (hadBirthday ? 0 : 1);
}

/** Whether a customer with this birth date is under the guardian age today. Unknown = adult. */
export function isMinorOn(birthDate: string | null, today: string, guardianAge: number): boolean {
  return birthDate !== null && ageOn(birthDate, today) < guardianAge;
}

/**
 * The consent records that count for a customer: for a minor, a "yes" to anything but fulfilment
 * counts only when a guardian gave it.
 */
export function effectiveConsentEvents<
  E extends {
    readonly purpose: ConsentPurpose;
    readonly action: ConsentAction;
    readonly guardianName?: string | null;
  },
>(events: readonly E[], minor: boolean): E[] {
  if (!minor) return [...events];
  return events.filter(
    (event) =>
      event.action === "withdraw" ||
      event.purpose === "fulfilment" ||
      (event.guardianName !== null && event.guardianName !== undefined),
  );
}

/**
 * Keywords: STOP, UNSUBSCRIBE, NO or বন্ধ withdraw marketing on every channel; STOP ALL or বন্ধ সব
 * also withdraw profiling and loyalty; START, SUBSCRIBE or চালু give marketing on that channel.
 */
const KEYWORDS: Readonly<Record<string, ConsentKeyword>> = {
  STOP: { action: "withdraw", purposes: ["marketing"], everyChannel: true },
  UNSUBSCRIBE: { action: "withdraw", purposes: ["marketing"], everyChannel: true },
  NO: { action: "withdraw", purposes: ["marketing"], everyChannel: true },
  বন্ধ: { action: "withdraw", purposes: ["marketing"], everyChannel: true },
  "STOP ALL": {
    action: "withdraw",
    purposes: ["marketing", "profiling", "loyalty"],
    everyChannel: true,
  },
  "বন্ধ সব": {
    action: "withdraw",
    purposes: ["marketing", "profiling", "loyalty"],
    everyChannel: true,
  },
  START: { action: "grant", purposes: ["marketing"], everyChannel: false },
  SUBSCRIBE: { action: "grant", purposes: ["marketing"], everyChannel: false },
  চালু: { action: "grant", purposes: ["marketing"], everyChannel: false },
};

/**
 * The consent change a reply asks for, or null. Case, spaces and trailing punctuation are ignored.
 * The pattern collapses runs of white space: "stop   all" → "stop all".
 * https://regex101.com/?regex=%5Cs%2B&testString=stop%20%20%20all
 * The second removes trailing dots and exclamation marks: "STOP!" → "STOP".
 * https://regex101.com/?regex=%5B.!%5D%2B%24&testString=STOP!
 */
export function consentKeywordOf(text: string): ConsentKeyword | null {
  const word = text
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!]+$/, "")
    .toUpperCase();
  return KEYWORDS[word] ?? null;
}
