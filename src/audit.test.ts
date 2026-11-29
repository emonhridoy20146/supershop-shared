import { describe, expect, it } from "vitest";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES, isAuditAction, isAuditEntityType } from "./audit";

describe("audit catalogue", () => {
  it("uses <entity>.<verb> keys with sentence-case labels", () => {
    for (const [key, label] of Object.entries(AUDIT_ACTIONS)) {
      expect(key).toMatch(/^[a-z_]+\.[a-z_]+$/);
      expect(label[0]).toBe(label[0]?.toUpperCase());
    }
  });

  it("recognises actions and entity types", () => {
    expect(isAuditAction("auth.login")).toBe(true);
    expect(isAuditAction("auth.nope")).toBe(false);
    expect(isAuditEntityType("user")).toBe(true);
    expect(isAuditEntityType("constructor")).toBe(false);
    expect(Object.keys(AUDIT_ENTITY_TYPES).length).toBeGreaterThan(5);
  });
});
