import { describe, expect, it } from "vitest";
import { maskName } from "./masking";

describe("maskName", () => {
  it("keeps the start of each word only", () => {
    expect(maskName("Rahim Uddin")).toBe("Ra*** Ud***");
    expect(maskName("  Md.  Karim  ")).toBe("M*** Ka***");
    expect(maskName("Al")).toBe("A***");
  });

  it("hides an empty name completely", () => {
    expect(maskName("   ")).toBe("***");
  });
});
