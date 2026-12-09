/**
 * Zod-free constants of `schemas/promotion-funders.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/promotion-funders.ts` re-exports them.
 */
import type { PromotionFunderKind } from "../schemas/promotion-funders";

export const PROMOTION_FUNDER_KINDS = ["bank", "mfs"] as const;

export const PROMOTION_FUNDER_KIND_LABELS: Record<PromotionFunderKind, string> = {
  bank: "Bank",
  mfs: "Mobile financial service",
};

/** The bank whose BIN prefix is the longest match for a card's first digits; null if none. */
export function funderForCardBin<
  F extends { readonly kind: PromotionFunderKind; readonly cardBinPrefixes: readonly string[] },
>(funders: readonly F[], cardBin: string): F | null {
  const matches = funders
    .filter((funder) => funder.kind === "bank")
    .flatMap((funder) =>
      funder.cardBinPrefixes
        .filter((prefix) => cardBin.startsWith(prefix) || prefix.startsWith(cardBin))
        .map((prefix) => ({ funder, length: Math.min(prefix.length, cardBin.length) })),
    )
    .sort((a, b) => b.length - a.length);
  return matches[0]?.funder ?? null;
}
