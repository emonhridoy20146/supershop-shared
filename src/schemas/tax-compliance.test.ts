import { describe, expect, it } from "vitest";
import { fiscalQuarterRange } from "./tax-compliance";

describe("fiscal quarters (FIN-18)", () => {
  it("runs July to June", () => {
    expect(fiscalQuarterRange(2026, 1)).toEqual({ from: "2026-07-01", to: "2026-09-30" });
    expect(fiscalQuarterRange(2026, 2)).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(fiscalQuarterRange(2026, 3)).toEqual({ from: "2027-01-01", to: "2027-03-31" });
    expect(fiscalQuarterRange(2027, 4)).toEqual({ from: "2028-04-01", to: "2028-06-30" });
  });
});
