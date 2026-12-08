import { describe, expect, it } from "vitest";
import {
  addDoNotCallBodySchema,
  DEFAULT_PROMO_SEND_WINDOW,
  dhakaMinuteOf,
  isInSendWindow,
  nextSendWindowStart,
  sendWindowSchema,
} from "./send-window";

describe("promotional send window (NTF-06, D-212)", () => {
  it("reads instants in Asia/Dhaka time", () => {
    // 03:00 UTC is 09:00 in Dhaka.
    expect(dhakaMinuteOf(new Date("2026-12-08T03:00:00Z"))).toBe(540);
    // 20:30 UTC is 02:30 the next day in Dhaka.
    expect(dhakaMinuteOf(new Date("2026-12-08T20:30:00Z"))).toBe(150);
  });

  it("opens at 9 am and closes at 8 pm by default", () => {
    const window = DEFAULT_PROMO_SEND_WINDOW;
    expect(isInSendWindow(new Date("2026-12-08T02:59:00Z"), window)).toBe(false);
    expect(isInSendWindow(new Date("2026-12-08T03:00:00Z"), window)).toBe(true);
    expect(isInSendWindow(new Date("2026-12-08T13:59:59Z"), window)).toBe(true);
    expect(isInSendWindow(new Date("2026-12-08T14:00:00Z"), window)).toBe(false);
  });

  it("waits for the next opening", () => {
    const window = DEFAULT_PROMO_SEND_WINDOW;
    const inside = new Date("2026-12-08T05:00:00Z");
    expect(nextSendWindowStart(inside, window)).toEqual(inside);
    // 07:30 Dhaka → 09:00 the same day.
    expect(nextSendWindowStart(new Date("2026-12-08T01:30:20Z"), window).toISOString()).toBe(
      "2026-12-08T03:00:00.000Z",
    );
    // 21:15 Dhaka → 09:00 the next day.
    expect(nextSendWindowStart(new Date("2026-12-08T15:15:00Z"), window).toISOString()).toBe(
      "2026-12-09T03:00:00.000Z",
    );
  });

  it("needs a window that ends after it starts", () => {
    expect(sendWindowSchema.safeParse({ from: "20:00", to: "09:00" }).success).toBe(false);
    expect(sendWindowSchema.safeParse({ from: "10:00", to: "18:30" }).success).toBe(true);
    expect(sendWindowSchema.safeParse({ from: "9:00", to: "18:30" }).success).toBe(false);
    const allDay = sendWindowSchema.parse({ from: "00:00", to: "24:00" });
    expect(isInSendWindow(new Date("2026-12-08T17:59:59Z"), allDay)).toBe(true);
  });

  it("takes Bangladeshi mobile numbers for the do-not-call list", () => {
    const id = "01936d6a-7e1c-7a8b-9c0d-1e2f3a4b5c6d";
    expect(addDoNotCallBodySchema.parse({ id, phone: "01712345678" }).source).toBe("staff");
    expect(addDoNotCallBodySchema.safeParse({ id, phone: "12345" }).success).toBe(false);
  });
});
