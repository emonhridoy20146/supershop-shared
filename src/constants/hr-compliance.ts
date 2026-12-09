/**
 * Zod-free constants of `schemas/hr-compliance.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/hr-compliance.ts` re-exports them.
 */
import { minutesOf } from "./hr";
import type { CommitteeProblem, CommitteeRole, ConsentKind } from "../schemas/hr-compliance";
import type { HrCaseStatus } from "../schemas/hr";

// Consents (HRM-14, HRM-18) -----------------------------------------------------------------------

export const CONSENT_KINDS = ["night_work", "digital_wage"] as const;

export const CONSENT_KIND_LABELS: Readonly<Record<ConsentKind, string>> = {
  night_work: "Night work between 10 pm and 6 am",
  digital_wage: "Wages paid by bank or mobile wallet",
};

/** Whether a consent of the kind covers the day. */
export function consentCovers(
  consents: readonly { kind: string; grantedOn: string; revokedOn: string | null }[],
  kind: ConsentKind,
  date: string,
): boolean {
  return consents.some(
    (consent) =>
      consent.kind === kind &&
      consent.grantedOn <= date &&
      (consent.revokedOn === null || consent.revokedOn > date),
  );
}

/** The night window of the Labour Act (s. 109): 10 pm to 6 am. */
export const NIGHT_FROM = "22:00";

export const NIGHT_TO = "06:00";

/** Whether a shift (start, end; an end at or before the start runs past midnight) touches 22:00–06:00. */
export function shiftTouchesNight(start: string, end: string): boolean {
  const from = minutesOf(start);
  let to = minutesOf(end);
  if (to <= from) to += 24 * 60;
  const windows: readonly [number, number][] = [
    [0, 6 * 60],
    [22 * 60, 30 * 60],
    [46 * 60, 48 * 60],
  ];
  return windows.some(([lo, hi]) => from < hi && to > lo);
}

// Harassment complaint committee (HRM-19) -------------------------------------------------------

export const COMMITTEE_ROLES = ["chair", "member", "external_member"] as const;

export const COMMITTEE_PROBLEMS = [
  "fewer_than_five",
  "women_not_majority",
  "chair_not_woman",
  "no_chair",
  "fewer_than_two_external",
] as const;

export const COMMITTEE_PROBLEM_LABELS: Readonly<Record<CommitteeProblem, string>> = {
  fewer_than_five: "The committee needs at least five members",
  women_not_majority: "Most members must be women",
  chair_not_woman: "The chair must be a woman",
  no_chair: "The committee has no chair",
  fewer_than_two_external: "At least two members must come from outside the business",
};

/**
 * The High Court guideline (BNWLA v. Bangladesh, 2009): at least five members, most of them
 * women, a woman as chair, and at least two from outside the organisation.
 */
export function committeeProblems(
  members: readonly { gender: string; role: CommitteeRole }[],
): CommitteeProblem[] {
  const problems: CommitteeProblem[] = [];
  if (members.length < 5) problems.push("fewer_than_five");
  const women = members.filter((member) => member.gender === "female").length;
  if (women * 2 <= members.length) problems.push("women_not_majority");
  const chairs = members.filter((member) => member.role === "chair");
  if (chairs.length === 0) problems.push("no_chair");
  else if (chairs.some((chair) => chair.gender !== "female")) problems.push("chair_not_woman");
  if (members.filter((member) => member.role === "external_member").length < 2) {
    problems.push("fewer_than_two_external");
  }
  return problems;
}

/** Working days the committee has to finish an inquiry (guideline: 30, extendable to 60). */
export const HR_CASE_INQUIRY_WORKING_DAYS = 30;

/** Which status may follow which. */
export const HR_CASE_NEXT: Readonly<Record<HrCaseStatus, readonly HrCaseStatus[]>> = {
  received: ["investigating", "dismissed"],
  investigating: ["resolved", "dismissed"],
  resolved: [],
  dismissed: [],
};
