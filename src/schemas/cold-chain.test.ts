import { describe, expect, it } from "vitest";
import {
  breachMarginDeci,
  COLD_UNIT_DEFAULT_RANGES,
  COLD_UNIT_KINDS,
  createColdUnitBodySchema,
  dispatchCheckConfigSchema,
  dispatchRange,
  formatTemperature,
  logTemperatureBodySchema,
  resolveDeviationBodySchema,
  sensorReadingsBodySchema,
  temperatureBreach,
  updateColdUnitBodySchema,
} from "./cold-chain";
import { DEFAULT_ROLE_PERMISSIONS } from "../permissions";
import { SETTING_DEFINITIONS } from "../settings";

const ID = "01936b2e-4b5c-7a8d-9e0f-1a2b3c4d5e6f";
const ID2 = "01936b2e-4b5c-7a8d-9e0f-1a2b3c4d5e70";

describe("temperatures", () => {
  it("formats tenths of a degree", () => {
    expect(formatTemperature(-185)).toBe("−18.5 °C");
    expect(formatTemperature(40)).toBe("4.0 °C");
    expect(formatTemperature(-5)).toBe("−0.5 °C");
    expect(formatTemperature(0)).toBe("0.0 °C");
  });

  it("finds the side and margin of a breach, limits inclusive", () => {
    const range = { minDeci: 0, maxDeci: 50 };
    expect(temperatureBreach(50, range)).toBeNull();
    expect(temperatureBreach(0, range)).toBeNull();
    expect(temperatureBreach(51, range)).toBe("too_warm");
    expect(temperatureBreach(-1, range)).toBe("too_cold");
    expect(breachMarginDeci(80, range)).toBe(30);
    expect(breachMarginDeci(-12, range)).toBe(12);
    expect(breachMarginDeci(25, range)).toBe(0);
  });

  it("has an ordered default range for every kind", () => {
    for (const kind of COLD_UNIT_KINDS) {
      const range = COLD_UNIT_DEFAULT_RANGES[kind];
      expect(range.maxDeci).toBeGreaterThan(range.minDeci);
    }
  });

  it("gives the cool-box range per condition", () => {
    const config = dispatchCheckConfigSchema.parse(
      SETTING_DEFINITIONS["online.coldDispatchCheck"].defaultValue,
    );
    expect(dispatchRange("chilled", config)).toEqual({ minDeci: -20, maxDeci: 80 });
    expect(dispatchRange("frozen", config).maxDeci).toBe(-150);
    expect(dispatchCheckConfigSchema.safeParse({ ...config, chilledMinDeci: 90 }).success).toBe(
      false,
    );
  });
});

describe("cold unit schemas", () => {
  const unit = {
    id: ID,
    branchId: ID2,
    code: "CH-01",
    name: "Dairy chiller",
    kind: "chiller",
    minTempDeci: 0,
    maxTempDeci: 50,
  };

  it("fills defaults and refuses an upside-down range or a float", () => {
    const parsed = createColdUnitBodySchema.parse(unit);
    expect(parsed.logIntervalMinutes).toBe(240);
    expect(parsed.alertDelayMinutes).toBe(0);
    expect(parsed.sensorId).toBeNull();
    expect(createColdUnitBodySchema.safeParse({ ...unit, maxTempDeci: 0 }).success).toBe(false);
    expect(createColdUnitBodySchema.safeParse({ ...unit, maxTempDeci: 4.5 }).success).toBe(false);
    expect(createColdUnitBodySchema.safeParse({ ...unit, minTempDeci: -401 }).success).toBe(false);
  });

  it("needs something to update and keeps a given range ordered", () => {
    expect(updateColdUnitBodySchema.safeParse({}).success).toBe(false);
    expect(updateColdUnitBodySchema.safeParse({ minTempDeci: 10, maxTempDeci: 5 }).success).toBe(
      false,
    );
    expect(updateColdUnitBodySchema.safeParse({ isActive: false }).success).toBe(true);
  });

  it("accepts manual and sensor readings", () => {
    expect(
      logTemperatureBodySchema.parse({ id: ID, unitId: ID2, temperatureDeci: 42 }).fileIds,
    ).toEqual([]);
    expect(
      sensorReadingsBodySchema.safeParse({
        readings: [{ sensorId: "S1", readAt: "2026-12-03T04:00:00Z", temperatureDeci: -190 }],
      }).success,
    ).toBe(true);
    expect(sensorReadingsBodySchema.safeParse({ readings: [] }).success).toBe(false);
  });

  it("requires the write-off document when goods were discarded", () => {
    const base = { correctiveAction: "Compressor repaired", productAction: "discarded" };
    expect(resolveDeviationBodySchema.safeParse(base).success).toBe(false);
    expect(
      resolveDeviationBodySchema.safeParse({
        ...base,
        stockDocument: { type: "destruction", id: ID },
      }).success,
    ).toBe(true);
    expect(
      resolveDeviationBodySchema.safeParse({ ...base, productAction: "none_needed" }).success,
    ).toBe(true);
  });
});

describe("cold chain permissions", () => {
  it("lets managers manage, floor staff log, and the auditor only view", () => {
    expect(DEFAULT_ROLE_PERMISSIONS.manager).toContain("cold_chain.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.supervisor).toContain("cold_chain.log");
    expect(DEFAULT_ROLE_PERMISSIONS.inventory).not.toContain("cold_chain.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.auditor).toContain("cold_chain.view");
    expect(DEFAULT_ROLE_PERMISSIONS.auditor).not.toContain("cold_chain.log");
  });
});
