import { describe, expect, it } from "vitest";
import { parseOrderLine, parseOrderText } from "./order-text";

describe("typed orders (ONL-26)", () => {
  it.each([
    ["2 kg rice", 2_000, "rice"],
    ["Rice miniket 1.5kg", 1_500, "rice miniket"],
    ["500 g sugar", 500, "sugar"],
    ["soybean oil 1 ltr", 1_000, "soybean oil"],
    ["x3 lux soap", 3_000, "lux soap"],
    ["3 x lux soap", 3_000, "lux soap"],
    ["2 rice", 2_000, "rice"],
    ["eggs 1 dozen", 12_000, "eggs"],
    ["৩টা সাবান", 3_000, "সাবান"],
    ["চাল ২.৫ কেজি", 2_500, "চাল"],
    ["1,5 kg potato", 1_500, "potato"],
  ])("reads %s", (line, qtyMilli, query) => {
    expect(parseOrderLine(line)).toEqual({ text: line, qtyMilli, query });
  });

  it("leaves numbers that are part of a name and quantities finer than a milli-unit", () => {
    expect(parseOrderLine("7up")).toEqual({ text: "7up", qtyMilli: null, query: "7up" });
    expect(parseOrderLine("7up 2")).toMatchObject({ qtyMilli: 2_000, query: "7up" });
    expect(parseOrderLine("0.5 g saffron")).toMatchObject({ qtyMilli: null });
    expect(parseOrderLine("salt").qtyMilli).toBeNull();
  });

  it("splits a message into lines and drops empty ones", () => {
    expect(
      parseOrderText("Assalamu alaikum\n2kg rice, oil 1l;\n\n+ 1 x\n").map((line) => [
        line.qtyMilli,
        line.query,
      ]),
    ).toEqual([
      [null, "assalamu alaikum"],
      [2_000, "rice"],
      [1_000, "oil"],
    ]);
  });
});
