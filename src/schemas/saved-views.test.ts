import { describe, expect, it } from "vitest";
import {
  createSavedViewBodySchema,
  MAX_SAVED_VIEW_CONFIG_BYTES,
  savedViewScreenSchema,
} from "./saved-views";

const id = "018f4b9e-7a10-7c3a-9b1e-2f6d8a4c5e70";

describe("saved view schemas", () => {
  it("accepts a table state and defaults to private", () => {
    const parsed = createSavedViewBodySchema.parse({
      id,
      screen: "purchase-orders",
      name: " Open orders ",
      config: {
        filters: { status: "approved" },
        columns: ["number", "supplier"],
        density: "compact",
      },
    });
    expect(parsed).toMatchObject({ name: "Open orders", isShared: false });
  });

  it("refuses odd screen keys and oversized configs", () => {
    expect(savedViewScreenSchema.safeParse("Products List").success).toBe(false);
    const config = { blob: "x".repeat(MAX_SAVED_VIEW_CONFIG_BYTES) };
    expect(
      createSavedViewBodySchema.safeParse({ id, screen: "products", name: "Big", config }).success,
    ).toBe(false);
  });
});
