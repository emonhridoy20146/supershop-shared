import { describe, expect, it } from "vitest";
import { isSettingKey, SETTING_DEFINITIONS, SETTING_KEYS, settingDefinition } from "./settings";

describe("settings registry", () => {
  it("has well-formed keys whose defaults pass their own schema", () => {
    for (const key of SETTING_KEYS) {
      expect(key).toMatch(/^[a-z]+\.[a-zA-Z]+$/);
      const definition = settingDefinition(key);
      expect(definition.schema.safeParse(definition.defaultValue).success, key).toBe(true);
      expect(key.startsWith(`${definition.group}.`)).toBe(true);
    }
  });

  it("uses the defaults stated in the business rules", () => {
    expect(SETTING_DEFINITIONS["sales.cashRoundingStepPaisa"].defaultValue).toBe(100);
    expect(SETTING_DEFINITIONS["sales.allowNegativeStock"].defaultValue).toBe(true);
    expect(SETTING_DEFINITIONS["sales.returnWindowDays"].defaultValue).toBe(7);
    expect(SETTING_DEFINITIONS["credit.overrideCeilingBp"].defaultValue).toBe(1000);
    expect(SETTING_DEFINITIONS["credit.offlineCapPaisa"].defaultValue).toBe(200_000);
    expect(SETTING_DEFINITIONS["pos.scaleBarcodePrefix"].defaultValue).toBe("2");
    expect(SETTING_DEFINITIONS["pos.scaleBarcodeValue"].defaultValue).toBe("weight");
  });

  it("validates values", () => {
    const rounding = SETTING_DEFINITIONS["sales.cashRoundingStepPaisa"].schema;
    expect(rounding.safeParse(50).success).toBe(true);
    expect(rounding.safeParse(75).success).toBe(false);
    expect(SETTING_DEFINITIONS["sales.returnWindowDays"].schema.safeParse(-1).success).toBe(false);
    expect(SETTING_DEFINITIONS["credit.offlineCapPaisa"].schema.safeParse(1.5).success).toBe(false);
  });

  it("recognises keys", () => {
    expect(isSettingKey("sales.returnWindowDays")).toBe(true);
    expect(isSettingKey("sales.unknown")).toBe(false);
    expect(isSettingKey("toString")).toBe(false);
  });
});
