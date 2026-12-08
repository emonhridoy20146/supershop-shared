import { describe, expect, it } from "vitest";
import {
  courierLocationMapBodySchema,
  courierRiskCheckBodySchema,
  courierRiskLevel,
  importCourierLocationsBodySchema,
} from "./courier-locations";

const config = { highBelowBp: 6000, minParcels: 3 };

describe("courier locations and phone risk (INT-13, INT-14, D-215)", () => {
  it("grades a delivery record in integers", () => {
    expect(courierRiskLevel({ parcels: 0, delivered: 0 }, config)).toEqual({
      level: "unknown",
      successBp: null,
    });
    expect(courierRiskLevel({ parcels: 2, delivered: 0 }, config).level).toBe("unknown");
    expect(courierRiskLevel({ parcels: 10, delivered: 5 }, config)).toEqual({
      level: "high",
      successBp: 5000,
    });
    expect(courierRiskLevel({ parcels: 3, delivered: 2 }, config)).toEqual({
      level: "medium",
      successBp: 6666,
    });
    expect(courierRiskLevel({ parcels: 10, delivered: 12 }, config)).toEqual({
      level: "low",
      successBp: 10_000,
    });
  });

  it("checks mappings, imports and phones", () => {
    expect(
      courierLocationMapBodySchema.safeParse({ courier: "pathao", district: "Dhaka", cityId: "1" })
        .success,
    ).toBe(true);
    expect(
      courierLocationMapBodySchema.safeParse({
        courier: "pathao",
        district: "Dhaka",
        area: "Banani",
        cityId: "1",
      }).success,
    ).toBe(false);
    expect(
      courierLocationMapBodySchema.safeParse({ courier: "pathao", district: "Gotham", cityId: "1" })
        .success,
    ).toBe(false);
    const rows = [
      { level: "city", externalId: "1", name: "Dhaka" },
      { level: "zone", externalId: "7", name: "Gulshan" },
      { level: "city", externalId: "1", name: "Dhaka again" },
    ];
    const issues = importCourierLocationsBodySchema.safeParse({ courier: "ecourier", rows }).error
      ?.issues;
    expect(issues?.map((issue) => issue.message)).toEqual(["Give its parent", "Listed twice"]);
    expect(
      courierRiskCheckBodySchema.parse({
        branchId: "01900000-0000-7000-8000-000000000001",
        phone: "+8801712345678",
      }).phone,
    ).toBe("01712345678");
  });
});
