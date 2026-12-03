import { describe, expect, it } from "vitest";
import {
  createProductProposalBodySchema,
  decideProductProposalBodySchema,
  dockConfigSchema,
  dockSlots,
  proposePriceListBodySchema,
  weekdayOf,
} from "./supplier-collaboration";

const ID = "0194f1c2-7a3b-7c00-8000-000000000001";
const config = {
  enabled: true,
  docks: 2,
  slotMinutes: 60,
  opensAt: "09:00",
  closesAt: "12:00",
  closedWeekdays: [5],
  bookAheadDays: 14,
};

describe("delivery slots (SUP-16)", () => {
  it("lists the day's slots with the docks still free", () => {
    // 2026-12-03 is a Thursday.
    expect(weekdayOf("2026-12-03")).toBe(4);
    const slots = dockSlots(config, "2026-12-03", [
      { startTime: "09:00", endTime: "11:00" },
      { startTime: "10:00", endTime: "11:00" },
    ]);
    expect(slots).toEqual([
      { startTime: "09:00", endTime: "10:00", capacity: 2, booked: 1, free: 1 },
      { startTime: "10:00", endTime: "11:00", capacity: 2, booked: 2, free: 0 },
      { startTime: "11:00", endTime: "12:00", capacity: 2, booked: 0, free: 2 },
    ]);
    // Friday is closed; a disabled dock has no slots.
    expect(dockSlots(config, "2026-12-04", [])).toEqual([]);
    expect(dockSlots({ ...config, enabled: false }, "2026-12-03", [])).toEqual([]);
    expect(dockConfigSchema.safeParse({ ...config, closesAt: "08:00" }).success).toBe(false);
  });
});

describe("supplier proposals (SUP-13, SUP-17)", () => {
  it("validates barcodes and the approval", () => {
    const base = {
      id: ID,
      name: "Chili sauce",
      packDescription: "340 g bottle",
      proposedCostPaisa: 9_000,
    };
    expect(
      createProductProposalBodySchema.safeParse({ ...base, barcode: "8901234567891" }).success,
    ).toBe(false);
    expect(
      createProductProposalBodySchema.parse({ ...base, barcode: "4006381333931" }).barcode,
    ).toBe("4006381333931");
    expect(decideProductProposalBodySchema.safeParse({ decision: "approve" }).success).toBe(false);
    expect(decideProductProposalBodySchema.safeParse({ decision: "reject" }).success).toBe(false);
    expect(
      proposePriceListBodySchema.safeParse({
        id: ID,
        effectiveFrom: "2026-12-10",
        lines: [
          { variantId: ID, costPaisa: 1 },
          { variantId: ID, costPaisa: 2 },
        ],
      }).success,
    ).toBe(false);
  });
});
