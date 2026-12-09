import { describe, expect, it } from "vitest";
import { createOverrideBodySchema, normalizeSupervisorCard, supervisorCardSchema } from "./index";

describe("supervisor cards (AUTH-17)", () => {
  it("reads magnetic stripe tracks and card numbers the same way however the reader frames them", () => {
    expect(normalizeSupervisorCard(";6011000990139424=2512?")).toBe("6011000990139424=2512");
    expect(normalizeSupervisorCard("%B6011000990139424^HOWLADER/MANAGER^2512?;")).toBe(
      "B6011000990139424^HOWLADER/MANAGER^2512",
    );
    expect(normalizeSupervisorCard("  0004 512 344 \n")).toBe("0004512344");
    expect(supervisorCardSchema.safeParse("12").success).toBe(false);
  });

  it("takes an approval with a PIN for a chosen approver, or a card alone", () => {
    const base = {
      id: "01a25c10-0001-7000-8000-d9e2f502015b",
      type: "price",
      reason: "Damaged pack",
    };
    const approverId = "01a25c10-0002-7000-8000-d9e2f502015b";
    expect(createOverrideBodySchema.safeParse({ ...base, approverId, pin: "2336" }).success).toBe(
      true,
    );
    expect(createOverrideBodySchema.safeParse({ ...base, cardCode: ";0004512344?" }).success).toBe(
      true,
    );
    expect(createOverrideBodySchema.safeParse({ ...base, approverId }).success).toBe(false);
    expect(
      createOverrideBodySchema.safeParse({ ...base, cardCode: "0004512344", pin: "2336" }).success,
    ).toBe(false);
  });
});
