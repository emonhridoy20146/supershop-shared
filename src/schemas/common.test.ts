import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  activeFilterSchema,
  basisPointsSchema,
  bdMobileSchema,
  bdPhoneSchema,
  booleanQuerySchema,
  businessDateSchema,
  dateRangeQueryShape,
  idParamSchema,
  idSchema,
  instantSchema,
  isOrderedDateRange,
  listQuerySchema,
  MAX_AMOUNT_PAISA,
  milliQtySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  ORDERED_RANGE_ERROR,
  paisaSchema,
  positiveMilliQtySchema,
  positivePaisaSchema,
  textSchema,
} from "./common";

const V7 = "01890a5d-ac96-774b-bcce-b302099a8057";
const V4 = "550e8400-e29b-41d4-a716-446655440000";

describe("ids", () => {
  it("accepts UUIDv7 only", () => {
    expect(idSchema.parse(V7)).toBe(V7);
    expect(idSchema.safeParse(V4).success).toBe(false);
    expect(idSchema.safeParse("1").success).toBe(false);
  });

  it("id params reject extra keys", () => {
    expect(idParamSchema.parse({ id: V7 })).toEqual({ id: V7 });
    expect(idParamSchema.safeParse({ id: V7, other: "x" }).success).toBe(false);
  });
});

describe("money, quantity and rate fields", () => {
  it("accept integers and reject floats, strings and unsafe values", () => {
    expect(paisaSchema.parse(-500)).toBe(-500);
    expect(nonNegativePaisaSchema.parse(0)).toBe(0);
    expect(positivePaisaSchema.parse(1)).toBe(1);
    for (const schema of [paisaSchema, nonNegativePaisaSchema, positivePaisaSchema]) {
      expect(schema.safeParse(12.5).success).toBe(false);
      expect(schema.safeParse("100").success).toBe(false);
      expect(schema.safeParse(Number.NaN).success).toBe(false);
      expect(schema.safeParse(MAX_AMOUNT_PAISA + 1).success).toBe(false);
    }
  });

  it("enforce sign rules", () => {
    expect(nonNegativePaisaSchema.safeParse(-1).success).toBe(false);
    expect(positivePaisaSchema.safeParse(0).success).toBe(false);
    expect(positiveMilliQtySchema.safeParse(0).success).toBe(false);
    expect(milliQtySchema.parse(-1250)).toBe(-1250);
    expect(milliQtySchema.safeParse(1.5).success).toBe(false);
  });

  it("basis points stay between 0 and 100%", () => {
    expect(basisPointsSchema.parse(1500)).toBe(1500);
    expect(basisPointsSchema.parse(0)).toBe(0);
    expect(basisPointsSchema.parse(10_000)).toBe(10_000);
    expect(basisPointsSchema.safeParse(10_001).success).toBe(false);
    expect(basisPointsSchema.safeParse(-1).success).toBe(false);
    expect(basisPointsSchema.safeParse(7.5).success).toBe(false);
  });
});

describe("text", () => {
  it("trims and enforces length", () => {
    const name = textSchema(5);
    expect(name.parse("  abc ")).toBe("abc");
    expect(name.safeParse("   ").success).toBe(false);
    expect(name.safeParse("abcdef").success).toBe(false);
    expect(textSchema(10, 3).safeParse("ab").success).toBe(false);
  });

  it("nullable text turns blanks into null", () => {
    const note = nullableTextSchema(10);
    expect(note.parse("  hi ")).toBe("hi");
    expect(note.parse("   ")).toBeNull();
    expect(note.parse(null)).toBeNull();
    expect(note.safeParse("x".repeat(11)).success).toBe(false);
  });
});

describe("phone fields", () => {
  it("normalise mobiles and reject landlines for mobile-only fields", () => {
    expect(bdMobileSchema.parse("+880 1712-345678")).toBe("01712345678");
    const landline = bdMobileSchema.safeParse("02-9123456");
    expect(landline.success).toBe(false);
    expect(landline.error?.issues[0]?.message).toContain("mobile");
  });

  it("accept landlines where any phone is allowed", () => {
    expect(bdPhoneSchema.parse("02-9123456")).toBe("029123456");
    expect(bdPhoneSchema.parse("01712345678")).toBe("01712345678");
    expect(bdPhoneSchema.safeParse("12345").success).toBe(false);
  });
});

describe("dates", () => {
  it("business dates must be real YYYY-MM-DD dates", () => {
    expect(businessDateSchema.parse("2026-11-29")).toBe("2026-11-29");
    expect(businessDateSchema.safeParse("2026-02-30").success).toBe(false);
    expect(businessDateSchema.safeParse("29-11-2026").success).toBe(false);
  });

  it("instants are ISO-8601 with Z or an offset", () => {
    expect(instantSchema.parse("2026-11-29T06:00:00.000Z")).toBe("2026-11-29T06:00:00.000Z");
    expect(instantSchema.parse("2026-11-29T12:00:00+06:00")).toBe("2026-11-29T12:00:00+06:00");
    expect(instantSchema.safeParse("2026-11-29").success).toBe(false);
  });

  it("date ranges must be ordered", () => {
    const range = z.object(dateRangeQueryShape).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);
    expect(range.safeParse({ from: "2026-11-01", to: "2026-11-29" }).success).toBe(true);
    expect(range.safeParse({ from: "2026-11-01" }).success).toBe(true);
    const reversed = range.safeParse({ from: "2026-11-29", to: "2026-11-01" });
    expect(reversed.success).toBe(false);
    expect(reversed.error?.issues[0]?.path).toEqual(["to"]);
  });
});

describe("list query", () => {
  const query = listQuerySchema({
    sort: ["name", "createdAt"],
    defaultSort: "name",
    filters: { status: activeFilterSchema, branchId: idSchema.optional() },
  });

  it("applies defaults", () => {
    expect(query.parse({})).toEqual({
      page: 1,
      pageSize: 25,
      q: undefined,
      sort: { field: "name", direction: "asc" },
      status: "active",
    });
  });

  it("coerces query-string numbers and parses descending sorts", () => {
    const parsed = query.parse({ page: "3", pageSize: "50", sort: "-createdAt", q: " rice " });
    expect(parsed.page).toBe(3);
    expect(parsed.pageSize).toBe(50);
    expect(parsed.q).toBe("rice");
    expect(parsed.sort).toEqual({ field: "createdAt", direction: "desc" });
  });

  it("treats an empty search as no search", () => {
    expect(query.parse({ q: "  " }).q).toBeUndefined();
  });

  it("rejects pages out of range, unknown sorts and unknown keys", () => {
    expect(query.safeParse({ pageSize: "101" }).success).toBe(false);
    expect(query.safeParse({ page: "0" }).success).toBe(false);
    expect(query.safeParse({ page: "1.5" }).success).toBe(false);
    expect(query.safeParse({ sort: "password" }).success).toBe(false);
    expect(query.safeParse({ sort: "--name" }).success).toBe(false);
    expect(query.safeParse({ hack: "1" }).success).toBe(false);
  });

  it("parses query-string booleans strictly", () => {
    expect(booleanQuerySchema.parse("true")).toBe(true);
    expect(booleanQuerySchema.parse("false")).toBe(false);
    expect(booleanQuerySchema.safeParse("yes").success).toBe(false);
  });
});
