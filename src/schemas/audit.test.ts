import { describe, expect, it } from "vitest";
import { auditListQuerySchema } from "./audit";

describe("auditListQuerySchema", () => {
  it("defaults to newest first", () => {
    expect(auditListQuerySchema.parse({}).sort).toEqual({ field: "at", direction: "desc" });
  });

  it("accepts known actions and entity types only", () => {
    expect(auditListQuerySchema.parse({ action: "auth.login", entityType: "user" }).action).toBe(
      "auth.login",
    );
    expect(auditListQuerySchema.safeParse({ action: "auth.hack" }).success).toBe(false);
    expect(auditListQuerySchema.safeParse({ entityType: "planet" }).success).toBe(false);
  });

  it("rejects reversed date ranges", () => {
    expect(auditListQuerySchema.safeParse({ from: "2026-11-30", to: "2026-11-01" }).success).toBe(
      false,
    );
  });
});
