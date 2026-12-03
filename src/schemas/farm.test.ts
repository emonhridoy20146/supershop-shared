import { describe, expect, it } from "vitest";
import { milliQty, paisa } from "../money";
import { createFarmerBodySchema, farmLineTotal, farmUnitPrice } from "./farm";

describe("farmer procurement (PUR-13)", () => {
  it("prices a grade from the benchmark, half-up", () => {
    expect(farmUnitPrice(paisa(4_000), 10_000)).toBe(4_000);
    expect(farmUnitPrice(paisa(4_000), 9_000)).toBe(3_600);
    expect(farmUnitPrice(paisa(3_333), 7_500)).toBe(2_500);
    expect(farmUnitPrice(paisa(3_331), 7_500)).toBe(2_498);
    // 12.5 kg at ৳36.00 a kg.
    expect(farmLineTotal(paisa(3_600), milliQty(12_500))).toBe(45_000);
  });

  it("onboards a farmer with an NID of a known length", () => {
    const base = {
      id: "01a2393f-1cc8-73bf-b62c-26a08c57c44b",
      name: "Abdul Karim",
      phone: "01712345678",
      address: "Char Rajibpur, Kurigram",
      mfsProvider: "bkash",
    };
    expect(createFarmerBodySchema.parse(base)).toMatchObject({ nidNo: null, note: null });
    expect(createFarmerBodySchema.safeParse({ ...base, nidNo: "12345" }).success).toBe(false);
    expect(createFarmerBodySchema.safeParse({ ...base, nidNo: "1991234567890" }).success).toBe(
      true,
    );
  });
});
