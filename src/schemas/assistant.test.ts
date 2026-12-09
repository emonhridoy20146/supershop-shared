import { describe, expect, it } from "vitest";
import { DEFAULT_ROLE_PERMISSIONS } from "../permissions";
import {
  askAssistantBodySchema,
  assistantToolsFor,
  citedSourceKeys,
  createSopBodySchema,
  updateSopBodySchema,
} from "./assistant";

const ID = "0190a3a4-0000-7000-8000-000000000001";

describe("SOP documents (AIA-01)", () => {
  it("defaults to every branch and every role", () => {
    const sop = createSopBodySchema.parse({ title: "Opening the shop", body: "Unlock, count." });
    expect(sop).toEqual({
      title: "Opening the shop",
      category: null,
      body: "Unlock, count.",
      branchId: null,
      roleIds: [],
    });
  });

  it("needs a title of three letters and a body", () => {
    expect(createSopBodySchema.safeParse({ title: "Op", body: "x" }).success).toBe(false);
    expect(createSopBodySchema.safeParse({ title: "Opening", body: "" }).success).toBe(false);
  });

  it("refuses an empty change", () => {
    expect(updateSopBodySchema.safeParse({}).success).toBe(false);
    expect(
      updateSopBodySchema.safeParse({ ifUnmodifiedSince: new Date().toISOString() }).success,
    ).toBe(false);
    expect(updateSopBodySchema.safeParse({ category: null }).success).toBe(true);
  });
});

describe("the assistant (AIA-01, 02)", () => {
  it("takes a question, optionally in a conversation", () => {
    expect(askAssistantBodySchema.parse({ question: " What time do we open? " }).question).toBe(
      "What time do we open?",
    );
    expect(askAssistantBodySchema.safeParse({ question: "Hi", conversationId: ID }).success).toBe(
      true,
    );
    expect(askAssistantBodySchema.safeParse({ question: "" }).success).toBe(false);
    expect(askAssistantBodySchema.safeParse({ question: "x".repeat(2001) }).success).toBe(false);
  });

  it("gives each asker only the tools their permissions allow", () => {
    expect(assistantToolsFor(new Set(["assistant.use"]))).toEqual(["search_sops"]);
    expect(assistantToolsFor(new Set(["assistant.use", "product.view", "analytics.view"]))).toEqual(
      ["search_sops", "find_products", "find_report_filters", "run_report"],
    );
  });

  it("reads the cited sources in order, once each", () => {
    expect(citedSourceKeys("Open at 8 [S2], close at 10 [S2][S10]. See [S] and [Sx] [S3")).toEqual([
      "S2",
      "S10",
    ]);
    expect(citedSourceKeys("No sources.")).toEqual([]);
  });

  it("grants the assistant to staff, SOPs to managers and review to auditors", () => {
    expect(DEFAULT_ROLE_PERMISSIONS.cashier).toContain("assistant.use");
    expect(DEFAULT_ROLE_PERMISSIONS.cashier).not.toContain("sop.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.manager).toContain("sop.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.auditor).toContain("assistant.review");
    expect(DEFAULT_ROLE_PERMISSIONS.owner).toContain("assistant.review");
    expect(DEFAULT_ROLE_PERMISSIONS.supplier).not.toContain("assistant.use");
  });
});
