import { describe, expect, it } from "vitest";
import { TASK_SOURCES } from "./workflow";
import {
  createShelfCameraBodySchema,
  emptyFindingCounts,
  osaBasisPoints,
  resolveShelfFindingBodySchema,
  shelfCaptureBodySchema,
  shelfCameraReportQuerySchema,
} from "./shelf-cameras";

const ID = "01936f4e-8c2a-7b3d-9e4f-5a6b7c8d9e0f";
const slot = {
  bay: 1,
  shelf: 2,
  position: 3,
  barcode: "8941100500101",
  facings: 2,
  labelSeen: true,
};

describe("shelf cameras (INT-17)", () => {
  it("registers a camera on a fixture, upper-casing its code", () => {
    const body = createShelfCameraBodySchema.parse({
      id: ID,
      branchId: ID,
      code: "cam-1",
      name: "Aisle 3 gondola",
      vendor: "Pilot vendor",
      fixtureId: ID,
    });
    expect(body).toMatchObject({ code: "CAM-1", bays: [], note: null });
    expect(createShelfCameraBodySchema.safeParse({ ...body, id: ID, bays: [1, 1] }).success).toBe(
      false,
    );
  });

  it("takes a capture with each slot once and a product for every facing", () => {
    const capture = { id: ID, capturedAt: "2026-12-08T04:00:00.000Z", slots: [slot] };
    const parsed = shelfCaptureBodySchema.parse(capture);
    expect(parsed.slots[0]).toMatchObject({ sku: null, labelPricePaisa: null, confidenceBp: null });
    expect(shelfCaptureBodySchema.safeParse({ ...capture, slots: [slot, slot] }).success).toBe(
      false,
    );
    expect(
      shelfCaptureBodySchema.safeParse({
        ...capture,
        slots: [{ ...slot, barcode: null }],
      }).success,
    ).toBe(false);
    expect(
      shelfCaptureBodySchema.safeParse({
        ...capture,
        slots: [{ ...slot, barcode: null, facings: 0 }],
      }).success,
    ).toBe(true);
  });

  it("asks why a finding is dismissed", () => {
    expect(resolveShelfFindingBodySchema.safeParse({ status: "dismissed" }).success).toBe(false);
    expect(resolveShelfFindingBodySchema.parse({ status: "fixed" }).note).toBeNull();
  });

  it("works out on-shelf availability half up", () => {
    expect(osaBasisPoints(2, 3)).toBe(6667);
    expect(osaBasisPoints(1, 3)).toBe(3333);
    expect(osaBasisPoints(0, 0)).toBeNull();
    expect(emptyFindingCounts().gap).toBe(0);
  });

  it("orders the report range and opens tasks of its own source", () => {
    expect(
      shelfCameraReportQuerySchema.safeParse({ from: "2026-12-09", to: "2026-12-08" }).success,
    ).toBe(false);
    expect(TASK_SOURCES).toContain("shelf_camera");
  });
});
