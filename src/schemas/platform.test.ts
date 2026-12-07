import { describe, expect, it } from "vitest";
import { isAuditAction } from "../audit";
import {
  API_KEY_PATTERN,
  API_KEY_SCOPES,
  createApiKeyBodySchema,
  createWebhookBodySchema,
  isWebhookEvent,
  WEBHOOK_EVENTS,
} from "./platform";

const id = "01890a5d-ac96-774b-bcce-b302099a8057";

describe("platform schemas (INT-05)", () => {
  it("every webhook event is an audit action", () => {
    expect(WEBHOOK_EVENTS.filter((event) => !isAuditAction(event))).toEqual([]);
    expect(isWebhookEvent("sale.completed")).toBe(true);
    expect(isWebhookEvent("user.created")).toBe(false);
  });

  it("API keys never carry sensitive scopes", () => {
    const forbidden = ["api_key.manage", "user.create", "role.manage", "platform.impersonate"];
    expect(API_KEY_SCOPES.filter((scope) => forbidden.includes(scope))).toEqual([]);
    expect(API_KEY_PATTERN.test(`ssk_AbCd1234_${"x".repeat(40)}`)).toBe(true);
    expect(API_KEY_PATTERN.test("ssk_short")).toBe(false);
  });

  it("validates a new key and a new webhook", () => {
    const key = createApiKeyBodySchema.parse({ id, name: "ERP", scopes: ["product.view"] });
    expect(key).toMatchObject({ branchIds: null, expiresInDays: null, allowedIps: [] });
    expect(
      createApiKeyBodySchema.safeParse({ id, name: "ERP", scopes: ["user.create"] }).success,
    ).toBe(false);
    const hook = createWebhookBodySchema.parse({
      id,
      name: "ERP",
      url: "https://erp.example.com/hooks",
      events: ["sale.completed"],
    });
    expect(hook).toMatchObject({ isActive: true, branchIds: null });
    expect(createWebhookBodySchema.safeParse({ ...hook, url: "ftp://x.example.com" }).success).toBe(
      false,
    );
  });
});
