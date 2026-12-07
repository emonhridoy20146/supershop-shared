import { describe, expect, it } from "vitest";
import { paisa } from "../money";
import { PERMISSIONS } from "../permissions";
import {
  DOC_REF_TYPES,
  DOC_REF_VIEW_PERMISSIONS,
  SOD_CONFLICTS,
  createTaskBodySchema,
  taskTemplateBodySchema,
  templateDueOn,
  approvalConditionsHold,
  approvalLevelSchema,
  approvalRuleBodySchema,
  createDelegationBodySchema,
  pickApprovalRule,
  sodConflicts,
  type ApprovalConditions,
} from "./workflow";

const ROLE = "0193a000-0000-7000-8000-000000000001";
const BRANCH = "0193a000-0000-7000-8000-000000000002";
const OTHER = "0193a000-0000-7000-8000-000000000003";

const none: ApprovalConditions = {
  minAmountPaisa: null,
  maxAmountPaisa: null,
  branchIds: [],
  minVarianceBp: null,
  maxMarginBp: null,
};

describe("approval conditions (WFL-01)", () => {
  it("holds with no conditions", () => {
    expect(approvalConditionsHold(none, { branchId: BRANCH, amountPaisa: 0 })).toBe(true);
  });

  it("checks the amount band inclusively", () => {
    const band = { ...none, minAmountPaisa: paisa(100_000), maxAmountPaisa: paisa(500_000) };
    expect(approvalConditionsHold(band, { branchId: BRANCH, amountPaisa: 99_999 })).toBe(false);
    expect(approvalConditionsHold(band, { branchId: BRANCH, amountPaisa: 100_000 })).toBe(true);
    expect(approvalConditionsHold(band, { branchId: BRANCH, amountPaisa: 500_000 })).toBe(true);
    expect(approvalConditionsHold(band, { branchId: BRANCH, amountPaisa: 500_001 })).toBe(false);
  });

  it("checks branches, variance and margin; a missing fact never matches", () => {
    expect(
      approvalConditionsHold({ ...none, branchIds: [OTHER] }, { branchId: BRANCH, amountPaisa: 1 }),
    ).toBe(false);
    const variance = { ...none, minVarianceBp: 500 };
    expect(
      approvalConditionsHold(variance, { branchId: BRANCH, amountPaisa: 1, varianceBp: 499 }),
    ).toBe(false);
    expect(
      approvalConditionsHold(variance, { branchId: BRANCH, amountPaisa: 1, varianceBp: 500 }),
    ).toBe(true);
    expect(approvalConditionsHold(variance, { branchId: BRANCH, amountPaisa: 1 })).toBe(false);
    const margin = { ...none, maxMarginBp: 300 };
    expect(
      approvalConditionsHold(margin, { branchId: BRANCH, amountPaisa: 1, marginBp: -200 }),
    ).toBe(true);
    expect(
      approvalConditionsHold(margin, { branchId: BRANCH, amountPaisa: 1, marginBp: 301 }),
    ).toBe(false);
    expect(
      approvalConditionsHold(margin, { branchId: BRANCH, amountPaisa: 1, marginBp: null }),
    ).toBe(false);
  });

  it("picks the highest-priority active matching rule, then the oldest", () => {
    const rules = [
      {
        id: "a",
        priority: 100,
        createdAt: "2026-01-02T00:00:00Z",
        isActive: true,
        conditions: none,
      },
      {
        id: "b",
        priority: 100,
        createdAt: "2026-01-01T00:00:00Z",
        isActive: true,
        conditions: none,
      },
      {
        id: "c",
        priority: 900,
        createdAt: "2026-01-01T00:00:00Z",
        isActive: false,
        conditions: none,
      },
      {
        id: "d",
        priority: 500,
        createdAt: "2026-01-01T00:00:00Z",
        isActive: true,
        conditions: { ...none, minAmountPaisa: paisa(1_000) },
      },
    ];
    expect(pickApprovalRule(rules, { branchId: BRANCH, amountPaisa: 10 })?.id).toBe("b");
    expect(pickApprovalRule(rules, { branchId: BRANCH, amountPaisa: 1_000 })?.id).toBe("d");
    expect(pickApprovalRule([], { branchId: BRANCH, amountPaisa: 1 })).toBeNull();
  });
});

describe("approval rule bodies", () => {
  it("needs an approver on every level and both halves of an escalation", () => {
    expect(approvalLevelSchema.safeParse({ name: "Manager" }).success).toBe(false);
    expect(
      approvalLevelSchema.safeParse({ name: "Manager", approverRoleIds: [ROLE] }).success,
    ).toBe(true);
    expect(
      approvalLevelSchema.safeParse({
        name: "Manager",
        approverRoleIds: [ROLE],
        escalateAfterHours: 24,
      }).success,
    ).toBe(false);
    expect(
      approvalLevelSchema.safeParse({
        name: "Manager",
        approverRoleIds: [ROLE],
        escalateAfterHours: 24,
        escalateToRoleIds: [ROLE],
      }).success,
    ).toBe(true);
  });

  it("allows one to five levels and an ordered amount band", () => {
    const level = { name: "L", approverRoleIds: [ROLE] };
    const base = { name: "Big orders", docType: "purchase_order" };
    expect(approvalRuleBodySchema.safeParse({ ...base, levels: [] }).success).toBe(false);
    expect(
      approvalRuleBodySchema.safeParse({ ...base, levels: Array(6).fill(level) }).success,
    ).toBe(false);
    expect(
      approvalRuleBodySchema.safeParse({ ...base, levels: Array(5).fill(level) }).success,
    ).toBe(true);
    expect(
      approvalRuleBodySchema.safeParse({
        ...base,
        levels: [level],
        conditions: { minAmountPaisa: paisa(2), maxAmountPaisa: paisa(1) },
      }).success,
    ).toBe(false);
  });

  it("refuses a delegation that ends before it starts", () => {
    const body = { id: "0193a000-0000-7000-8000-000000000009", toUserId: ROLE };
    expect(
      createDelegationBodySchema.safeParse({
        ...body,
        fromDate: "2026-12-10",
        toDate: "2026-12-09",
      }).success,
    ).toBe(false);
    expect(
      createDelegationBodySchema.safeParse({
        ...body,
        fromDate: "2026-12-10",
        toDate: "2026-12-10",
      }).success,
    ).toBe(true);
  });
});

describe("segregation of duties (WFL-04)", () => {
  it("names only known permissions", () => {
    for (const pair of SOD_CONFLICTS) {
      expect(PERMISSIONS).toContain(pair.a);
      expect(PERMISSIONS).toContain(pair.b);
      expect(pair.a).not.toBe(pair.b);
    }
  });

  it("flags the pairs held together", () => {
    expect(sodConflicts(["stock.adjust"])).toEqual([]);
    expect(
      sodConflicts(["stock.adjust", "stock.adjust.approve", "po.create"]).map((c) => c.b),
    ).toEqual(["stock.adjust.approve"]);
  });
});

describe("tasks and documents (WFL-05, WFL-06)", () => {
  it("names a known read permission for every document type", () => {
    for (const type of DOC_REF_TYPES) expect(PERMISSIONS).toContain(DOC_REF_VIEW_PERMISSIONS[type]);
  });

  it("schedules daily, weekly and monthly checklists", () => {
    const daily = { recurrence: "daily" as const, weekday: null, monthDay: null };
    expect(templateDueOn(daily, "2026-12-07")).toBe(true);
    // 2026-12-07 is a Monday.
    const monday = { recurrence: "weekly" as const, weekday: 1, monthDay: null };
    expect(templateDueOn(monday, "2026-12-07")).toBe(true);
    expect(templateDueOn(monday, "2026-12-08")).toBe(false);
    const tenth = { recurrence: "monthly" as const, weekday: null, monthDay: 10 };
    expect(templateDueOn(tenth, "2026-12-10")).toBe(true);
    expect(templateDueOn(tenth, "2026-12-11")).toBe(false);
  });

  it("checks template recurrence fields and task assignees", () => {
    const base = {
      name: "Opening",
      title: "Opening checklist",
      checklist: [{ label: "Lights on" }],
      dueTime: "09:30",
    };
    expect(taskTemplateBodySchema.safeParse({ ...base, recurrence: "daily" }).success).toBe(true);
    expect(taskTemplateBodySchema.safeParse({ ...base, recurrence: "weekly" }).success).toBe(false);
    expect(
      taskTemplateBodySchema.safeParse({ ...base, recurrence: "daily", dueTime: "24:00" }).success,
    ).toBe(false);
    const task = { id: ROLE, branchId: BRANCH, title: "Pull expired yoghurt" };
    expect(createTaskBodySchema.safeParse(task).success).toBe(true);
    expect(
      createTaskBodySchema.safeParse({ ...task, assignedToUserId: OTHER, assignedToRoleId: ROLE })
        .success,
    ).toBe(false);
    expect(createTaskBodySchema.safeParse({ ...task, refType: "sale" }).success).toBe(false);
  });
});
