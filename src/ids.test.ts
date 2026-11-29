import { describe, expect, it } from "vitest";
import { idSchema } from "./schemas/common";
import { createUuidV7Generator, isUuidV7, uuidv7, uuidv7Timestamp } from "./ids";

describe("uuidv7", () => {
  it("produces RFC 9562 version-7 ids that the id schema accepts", () => {
    const id = uuidv7();
    expect(isUuidV7(id)).toBe(true);
    expect(id[14]).toBe("7");
    expect(["8", "9", "a", "b"]).toContain(id[19]);
    expect(idSchema.safeParse(id).success).toBe(true);
  });

  it("embeds the timestamp", () => {
    const generate = createUuidV7Generator();
    const now = Date.UTC(2026, 10, 29, 6, 0, 0, 123);
    expect(uuidv7Timestamp(generate(now))).toBe(now);
  });

  it("is strictly increasing within the same millisecond and across many calls", () => {
    const generate = createUuidV7Generator();
    const now = Date.UTC(2026, 10, 29);
    const ids = Array.from({ length: 5000 }, () => generate(now));
    for (let index = 1; index < ids.length; index += 1) {
      expect((ids[index] ?? "") > (ids[index - 1] ?? "")).toBe(true);
    }
    expect(new Set(ids).size).toBe(ids.length);
    // 5000 ids cannot fit one millisecond's counter: the clock was borrowed forward, never back.
    expect(uuidv7Timestamp(ids.at(-1) ?? "")).toBeGreaterThan(now);
  });

  it("never goes backwards when the clock does", () => {
    const generate = createUuidV7Generator();
    const later = generate(Date.UTC(2026, 10, 29, 12));
    const earlier = generate(Date.UTC(2026, 10, 29, 11));
    expect(earlier > later).toBe(true);
  });

  it("rejects impossible timestamps", () => {
    const generate = createUuidV7Generator();
    expect(() => generate(-1)).toThrow(RangeError);
    expect(() => generate(2 ** 48)).toThrow(RangeError);
    expect(() => generate(1.5)).toThrow(RangeError);
  });

  it("validates ids", () => {
    expect(isUuidV7("550e8400-e29b-41d4-a716-446655440000")).toBe(false);
    expect(isUuidV7("01890A5D-AC96-774B-BCCE-B302099A8057")).toBe(false);
    expect(() => uuidv7Timestamp("nope")).toThrow(RangeError);
  });
});
