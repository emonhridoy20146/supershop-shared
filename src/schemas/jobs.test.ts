import { describe, expect, it } from "vitest";
import { markdownPercentFor } from "./jobs";

describe("near-expiry markdowns (PRC-09)", () => {
  it("deepens the markdown as the expiry comes closer", () => {
    expect(markdownPercentFor(40, 30)).toBe(0);
    expect(markdownPercentFor(30, 30)).toBe(10);
    expect(markdownPercentFor(14, 30)).toBe(20);
    expect(markdownPercentFor(7, 30)).toBe(30);
    expect(markdownPercentFor(0, 30)).toBe(50);
    expect(markdownPercentFor(-1, 30)).toBe(0);
  });
});
