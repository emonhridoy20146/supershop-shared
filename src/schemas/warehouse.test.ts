import { describe, expect, it } from "vitest";
import {
  approveReplenishmentBodySchema,
  binMoveBodySchema,
  crossDockBodySchema,
  dispatchShipmentBodySchema,
  pickLineBodySchema,
  receiveShipmentBodySchema,
  createBinBodySchema,
  createQualityCheckBodySchema,
  generateBinsBodySchema,
  generatedBinCode,
  putawayZoneRulesBodySchema,
} from "./warehouse";
import { createBranchBodySchema } from "./org";
import { createLocationBodySchema } from "./inventory";

const ID = "0194f1c2-7a3b-7c00-8000-000000000001";
const ID2 = "0194f1c2-7a3b-7c00-8000-000000000002";

describe("warehouse schemas (WMS-01…03, 09)", () => {
  it("defaults a new branch to a store and accepts a warehouse", () => {
    const base = { id: ID, code: "DC1", name: "Central DC" };
    expect(createBranchBodySchema.parse(base).type).toBe("store");
    expect(createBranchBodySchema.parse({ ...base, type: "warehouse" }).type).toBe("warehouse");
  });

  it("keeps quarantine locations unsellable", () => {
    const body = { id: ID, code: "QUAR", name: "Quarantine", type: "quarantine" };
    expect(createLocationBodySchema.safeParse(body).success).toBe(true);
    expect(createLocationBodySchema.safeParse({ ...body, isSellable: true }).success).toBe(false);
  });

  it("upper-cases bin codes and parts, and rejects spaces", () => {
    const bin = createBinBodySchema.parse({ id: ID, locationId: ID2, code: "a-01-02", zone: "a" });
    expect(bin).toMatchObject({
      code: "A-01-02",
      zone: "A",
      capacityMilli: null,
      isPickable: true,
    });
    expect(
      createBinBodySchema.safeParse({ id: ID, locationId: ID2, code: "A 1", zone: "A" }).success,
    ).toBe(false);
  });

  it("generates codes and caps the size of a layout", () => {
    expect(generatedBinCode("A", 1, 12, 3)).toBe("A-01-12-3");
    const layout = {
      locationId: ID,
      zone: "B",
      aisles: { from: 1, to: 10 },
      racks: { from: 1, to: 10 },
      shelves: { from: 1, to: 5 },
    };
    expect(generateBinsBodySchema.safeParse(layout).success).toBe(true);
    expect(
      generateBinsBodySchema.safeParse({ ...layout, shelves: { from: 1, to: 6 } }).success,
    ).toBe(false);
    expect(
      generateBinsBodySchema.safeParse({ ...layout, aisles: { from: 3, to: 2 } }).success,
    ).toBe(false);
  });

  it("needs at least one bin, and two different ones, for a move", () => {
    const move = { id: ID, variantId: ID2, qtyMilli: 1_000 };
    expect(binMoveBodySchema.safeParse({ ...move, fromBinId: null, toBinId: ID }).success).toBe(
      true,
    );
    expect(binMoveBodySchema.safeParse({ ...move, fromBinId: null, toBinId: null }).success).toBe(
      false,
    );
    expect(binMoveBodySchema.safeParse({ ...move, fromBinId: ID, toBinId: ID }).success).toBe(
      false,
    );
    expect(
      binMoveBodySchema.safeParse({ ...move, fromBinId: ID, toBinId: null, qtyMilli: 1.5 }).success,
    ).toBe(false);
  });

  it("requires a reason to reject or quarantine", () => {
    const check = { id: ID, goodsReceiptItemId: ID2, qtyMilli: 2_000 };
    expect(createQualityCheckBodySchema.safeParse({ ...check, result: "accept" }).success).toBe(
      true,
    );
    expect(createQualityCheckBodySchema.safeParse({ ...check, result: "reject" }).success).toBe(
      false,
    );
    expect(
      createQualityCheckBodySchema.safeParse({
        ...check,
        result: "quarantine",
        reason: "Seal broken",
      }).success,
    ).toBe(true);
  });

  it("allows one zone per category", () => {
    const rule = { categoryId: ID, zone: "c" };
    expect(putawayZoneRulesBodySchema.parse({ rules: [rule] }).rules[0]?.zone).toBe("C");
    expect(putawayZoneRulesBodySchema.safeParse({ rules: [rule, rule] }).success).toBe(false);
  });

  it("keeps damaged units inside what was received, and lines unique (WMS-07)", () => {
    const line = { itemId: ID, receivedMilli: 5000, damagedMilli: 1000 };
    expect(receiveShipmentBodySchema.safeParse({ lines: [line] }).success).toBe(true);
    expect(
      receiveShipmentBodySchema.safeParse({ lines: [{ ...line, damagedMilli: 6000 }] }).success,
    ).toBe(false);
    expect(receiveShipmentBodySchema.safeParse({ lines: [line, line] }).success).toBe(false);
    expect(
      receiveShipmentBodySchema.parse({ lines: [{ itemId: ID, receivedMilli: 0 }] }).lines[0],
    ).toMatchObject({ damagedMilli: 0, note: null });
  });

  it("lists each branch once in a cross-dock and each line once in an approval", () => {
    const allocation = { toBranchId: ID, lines: [{ variantId: ID2, qtyMilli: 1000 }] };
    expect(
      crossDockBodySchema.safeParse({ goodsReceiptId: ID, allocations: [allocation] }).success,
    ).toBe(true);
    expect(
      crossDockBodySchema.safeParse({ goodsReceiptId: ID, allocations: [allocation, allocation] })
        .success,
    ).toBe(false);
    const approval = { itemId: ID, approvedMilli: 0 };
    expect(approveReplenishmentBodySchema.safeParse({ lines: [approval] }).success).toBe(true);
    expect(approveReplenishmentBodySchema.safeParse({ lines: [approval, approval] }).success).toBe(
      false,
    );
  });

  it("needs a product code to confirm a pick, and a Bangladeshi mobile for a driver", () => {
    expect(pickLineBodySchema.safeParse({ pickedMilli: 1000, productCode: "" }).success).toBe(
      false,
    );
    expect(
      pickLineBodySchema.parse({ pickedMilli: 0, binCode: "a-01", productCode: "SKU1" }).binCode,
    ).toBe("A-01");
    expect(dispatchShipmentBodySchema.safeParse({ driverPhone: "01711000000" }).success).toBe(true);
    expect(dispatchShipmentBodySchema.safeParse({ driverPhone: "12345" }).success).toBe(false);
  });
});
