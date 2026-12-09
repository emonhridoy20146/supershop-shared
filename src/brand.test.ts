import { describe, expect, it } from "vitest";
import { BRAND_COLOR, BRAND_LOCKUP, BRAND_MARK, BRAND_NAME, BRAND_WORDS } from "./brand";

describe("brand", () => {
  it("carries the full shop name", () => {
    expect(BRAND_NAME).toBe("Howlader Supershop");
  });

  it("holds closed outlines for the mark and both words", () => {
    for (const d of [
      BRAND_MARK.body,
      BRAND_MARK.accent,
      BRAND_WORDS.howlader,
      BRAND_WORDS.supershop,
    ]) {
      expect(d.startsWith("M")).toBe(true);
      expect(d.endsWith("Z")).toBe(true);
    }
  });

  it("keeps every part of a lockup inside its box", () => {
    for (const lockup of [BRAND_LOCKUP.horizontal, BRAND_LOCKUP.stacked]) {
      for (const part of [lockup.mark, lockup.howlader, lockup.supershop]) {
        expect(part.scale).toBeGreaterThan(0);
        expect(part.x).toBeLessThan(lockup.width);
        expect(part.y).toBeLessThan(lockup.height);
      }
    }
  });

  it("gives the colours as six-digit sRGB", () => {
    for (const theme of [BRAND_COLOR.light, BRAND_COLOR.dark]) {
      for (const hex of Object.values(theme)) expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
