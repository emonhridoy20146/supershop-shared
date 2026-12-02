import { describe, expect, expectTypeOf, it } from "vitest";
import { PAYMENT_METHODS } from "../pricing/constants";
import type { CartCharge, DiscountKind, PriceSource } from "../pricing/types";
import { canMoveOrder, ORDER_STATUSES } from "./orders";
import {
  CASH_MOVEMENT_TYPE_LABELS,
  CASH_MOVEMENT_TYPES,
  SALE_CHARGE_TYPES,
  SALE_DISCOUNT_KINDS,
  SALE_PRICE_SOURCES,
  type SaleChargeType,
  type SaleDiscountKind,
  type SalePriceSource,
} from "./sales";
import {
  CREDIT_ACCOUNT_STATUS_LABELS,
  CREDIT_ACCOUNT_STATUSES,
  POINTS_ENTRY_TYPES,
} from "./customers";

describe("stored sale values", () => {
  it("cover every value the pricing engine can produce", () => {
    // The database enums are built from these lists: a value the engine adds must be stored too.
    expectTypeOf<SalePriceSource>().toEqualTypeOf<PriceSource>();
    expectTypeOf<SaleDiscountKind>().toEqualTypeOf<DiscountKind>();
    expectTypeOf<SaleChargeType>().toEqualTypeOf<CartCharge["type"]>();
    expect(new Set(SALE_PRICE_SOURCES).size).toBe(SALE_PRICE_SOURCES.length);
    expect(new Set(SALE_DISCOUNT_KINDS).size).toBe(SALE_DISCOUNT_KINDS.length);
    expect(new Set(SALE_CHARGE_TYPES).size).toBe(SALE_CHARGE_TYPES.length);
  });

  it("labels every cash movement type and credit status", () => {
    expect(Object.keys(CASH_MOVEMENT_TYPE_LABELS).sort()).toEqual([...CASH_MOVEMENT_TYPES].sort());
    expect(Object.keys(CREDIT_ACCOUNT_STATUS_LABELS).sort()).toEqual(
      [...CREDIT_ACCOUNT_STATUSES].sort(),
    );
    expect(POINTS_ENTRY_TYPES).toContain("earn");
    expect(PAYMENT_METHODS).toContain("cash");
  });
});

describe("cash counts", () => {
  it("adds up a denomination count and rejects unknown notes", async () => {
    const { denominationTotal, denominationCountSchema } = await import("./sales");
    expect(denominationTotal({ "1000": 2, "500": 1, "20": 3, "1": 7 })).toBe(256_700);
    expect(denominationTotal({})).toBe(0);
    expect(() => denominationTotal({ "3": 1 })).toThrow(RangeError);
    expect(denominationCountSchema.safeParse({ "1000": 1, "7": 2 }).success).toBe(false);
    expect(denominationCountSchema.safeParse({ "100": -1 }).success).toBe(false);
  });
});

describe("online order workflow (ONL-05)", () => {
  it("allows only the workflow's moves", () => {
    expect(canMoveOrder("placed", "confirmed")).toBe(true);
    expect(canMoveOrder("packed", "delivered")).toBe(true);
    expect(canMoveOrder("delivered", "returned")).toBe(true);
    expect(canMoveOrder("placed", "packed")).toBe(false);
    expect(canMoveOrder("cancelled", "confirmed")).toBe(false);
    for (const status of ORDER_STATUSES) expect(canMoveOrder(status, status)).toBe(false);
  });
});

describe("online orders after packing (D-122)", () => {
  it("are returned, never cancelled", () => {
    expect(canMoveOrder("packed", "returned")).toBe(true);
    expect(canMoveOrder("packed", "cancelled")).toBe(false);
  });
});
