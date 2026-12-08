import { describe, expect, it } from "vitest";
import { API_KEY_SCOPES } from "./platform";
import {
  createLabelScaleBodySchema,
  labelScaleLoadBodySchema,
  labelScalePluQuerySchema,
  scaleLabelName,
  scalePluAttributesBodySchema,
  updateLabelScaleBodySchema,
} from "./label-scales";

const ID = "01936f4e-8c2a-7b3d-9e4f-5a6b7c8d9e0f";
const SUM = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

describe("label scales (INT-12)", () => {
  it("registers a scale with safe defaults and an upper-case code", () => {
    const body = createLabelScaleBodySchema.parse({
      id: ID,
      branchId: ID,
      code: "sc-01",
      name: "Fish counter",
      vendor: "digi",
      host: "192.168.1.40",
      port: 5001,
    });
    expect(body.code).toBe("SC-01");
    expect(body.categoryIds).toEqual([]);
    expect(body.pluCapacity).toBe(4000);
    expect(body.weighingScaleId).toBeNull();
  });

  it("refuses a host that is a URL and a code with spaces", () => {
    const base = { id: ID, branchId: ID, name: "Fish", vendor: "cas" };
    expect(
      createLabelScaleBodySchema.safeParse({ ...base, code: "SC 1", host: null }).success,
    ).toBe(false);
    expect(
      createLabelScaleBodySchema.safeParse({ ...base, code: "SC1", host: "http://x" }).success,
    ).toBe(false);
    expect(
      createLabelScaleBodySchema.safeParse({ ...base, code: "SC1", host: "scale-fish.local" })
        .success,
    ).toBe(true);
  });

  it("needs a change to update", () => {
    expect(updateLabelScaleBodySchema.safeParse({}).success).toBe(false);
    expect(updateLabelScaleBodySchema.safeParse({ isActive: false }).success).toBe(true);
  });

  it("asks why a load failed and checks the checksum", () => {
    expect(
      labelScaleLoadBodySchema.safeParse({ id: ID, checksum: SUM, status: "failed", pluCount: 0 })
        .success,
    ).toBe(false);
    expect(
      labelScaleLoadBodySchema.safeParse({ id: ID, checksum: "XYZ", status: "loaded", pluCount: 3 })
        .success,
    ).toBe(false);
    expect(
      labelScaleLoadBodySchema.parse({ id: ID, checksum: SUM, status: "loaded", pluCount: 3 })
        .error,
    ).toBeNull();
    expect(labelScalePluQuerySchema.parse({}).format).toBe("json");
  });

  it("limits PLU details to what a scale holds", () => {
    const ok = { labelName: null, tareMilli: 25, useByDays: 2, labelText: null };
    expect(scalePluAttributesBodySchema.safeParse(ok).success).toBe(true);
    expect(scalePluAttributesBodySchema.safeParse({ ...ok, tareMilli: 10_000 }).success).toBe(
      false,
    );
    expect(
      scalePluAttributesBodySchema.safeParse({ ...ok, labelName: "x".repeat(41) }).success,
    ).toBe(false);
    expect(scaleLabelName(`  ${"Rui fish ".repeat(8)}`)).toBe(
      "Rui fish Rui fish Rui fish Rui fish Rui",
    );
  });

  it("lets a scale bridge key pull PLUs", () => {
    expect(API_KEY_SCOPES).toContain("label_scale.sync");
  });
});
