import { describe, expect, it } from "vitest";
import {
  addCommitteeMemberBodySchema,
  addHrCaseEventBodySchema,
  committeeProblems,
  consentCovers,
  shiftTouchesNight,
} from "./hr-compliance";

describe("consents (HRM-14, HRM-18)", () => {
  it("knows when a shift touches 10 pm – 6 am", () => {
    expect(shiftTouchesNight("09:00", "17:00")).toBe(false);
    expect(shiftTouchesNight("14:00", "22:00")).toBe(false);
    expect(shiftTouchesNight("14:00", "22:30")).toBe(true);
    expect(shiftTouchesNight("06:00", "14:00")).toBe(false);
    expect(shiftTouchesNight("05:30", "13:30")).toBe(true);
    expect(shiftTouchesNight("20:00", "02:00")).toBe(true);
    expect(shiftTouchesNight("23:00", "07:00")).toBe(true);
  });

  it("covers the days from the grant until the withdrawal", () => {
    const consents = [{ kind: "night_work", grantedOn: "2026-11-01", revokedOn: "2026-12-01" }];
    expect(consentCovers(consents, "night_work", "2026-10-31")).toBe(false);
    expect(consentCovers(consents, "night_work", "2026-11-15")).toBe(true);
    expect(consentCovers(consents, "night_work", "2026-12-01")).toBe(false);
    expect(consentCovers(consents, "digital_wage", "2026-11-15")).toBe(false);
  });
});

describe("complaint committee (HRM-19)", () => {
  it("checks the High Court guideline's make-up", () => {
    const woman = { gender: "female", role: "member" as const };
    const man = { gender: "male", role: "member" as const };
    expect(
      committeeProblems([
        { gender: "female", role: "chair" },
        woman,
        man,
        { gender: "female", role: "external_member" },
        { gender: "male", role: "external_member" },
      ]),
    ).toEqual([]);
    expect(committeeProblems([{ gender: "male", role: "chair" }, man, woman])).toEqual([
      "fewer_than_five",
      "women_not_majority",
      "chair_not_woman",
      "fewer_than_two_external",
    ]);
    expect(committeeProblems([woman])).toContain("no_chair");
    expect(
      addCommitteeMemberBodySchema.safeParse({
        id: "0194f1c2-7a3b-7c00-8000-000000000001",
        employeeId: "0194f1c2-7a3b-7c00-8000-000000000002",
        name: "X",
        gender: "female",
        role: "external_member",
        fromDate: "2026-12-01",
      }).success,
    ).toBe(false);
  });

  it("asks for the outcome when a case closes", () => {
    expect(
      addHrCaseEventBodySchema.safeParse({ note: "Decided", status: "resolved" }).success,
    ).toBe(false);
  });
});
