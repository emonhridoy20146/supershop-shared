/**
 * PRC-15 / PRC-16 (D-191): the register of banks and MFS providers that fund promotions. A bank
 * names its card BIN prefixes: they tie a card-tender offer and a bank reward-point redemption at
 * the counter to the bank that pays for it (claimed in its claim file).
 */
import { z } from "zod";
import {
  bdPhoneSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  listQuerySchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import { emailSchema } from "./credentials";

export const PROMOTION_FUNDER_KINDS = ["bank", "mfs"] as const;
export type PromotionFunderKind = (typeof PROMOTION_FUNDER_KINDS)[number];
export const PROMOTION_FUNDER_KIND_LABELS: Record<PromotionFunderKind, string> = {
  bank: "Bank",
  mfs: "Mobile financial service",
};

const MAX_BINS = 500;
const MAX_NAME = 120;
const MAX_CODE = 20;

/** First 4 to 8 card digits; never a full card number. */
const binPrefixSchema = z
  .string()
  .regex(/^\d{4,8}$/, { error: "Use the first 4 to 8 card digits" });

const funderShape = {
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9_-]{1,19}$/, {
      error: "Use 2–20 letters, digits, dashes or underscores",
    })
    .max(MAX_CODE),
  name: textSchema(MAX_NAME),
  kind: z.enum(PROMOTION_FUNDER_KINDS),
  contactName: nullableTextSchema(MAX_NAME).default(null),
  phone: bdPhoneSchema.nullable().default(null),
  /** Where the claim file is sent. */
  claimEmail: emailSchema.nullable().default(null),
  /** Bank only: card BIN prefixes issued by the bank. */
  cardBinPrefixes: z.array(binPrefixSchema).max(MAX_BINS).default([]),
  /** Bank only (PRC-16): its customers may pay with reward points at the counter. */
  acceptsRewardPoints: z.boolean().default(false),
  isActive: z.boolean().default(true),
};

function funderIssues(
  funder: { kind?: PromotionFunderKind; cardBinPrefixes?: string[]; acceptsRewardPoints?: boolean },
  ctx: z.RefinementCtx,
): void {
  if (funder.kind === "mfs" && (funder.cardBinPrefixes?.length ?? 0) > 0) {
    ctx.addIssue({
      code: "custom",
      path: ["cardBinPrefixes"],
      message: "Only a bank has card BINs",
    });
  }
  if (funder.kind === "mfs" && funder.acceptsRewardPoints === true) {
    ctx.addIssue({
      code: "custom",
      path: ["acceptsRewardPoints"],
      message: "Reward points are a bank tender",
    });
  }
  if (funder.acceptsRewardPoints === true && (funder.cardBinPrefixes?.length ?? 0) === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["cardBinPrefixes"],
      message: "Give the bank's card BINs: a redemption is matched to the bank by the card",
    });
  }
  const bins = funder.cardBinPrefixes ?? [];
  if (new Set(bins).size !== bins.length) {
    ctx.addIssue({ code: "custom", path: ["cardBinPrefixes"], message: "A BIN is listed twice" });
  }
}

export const createPromotionFunderBodySchema = z
  .strictObject({ id: idSchema, ...funderShape })
  .superRefine(funderIssues);
export type CreatePromotionFunderBody = z.input<typeof createPromotionFunderBodySchema>;

/** The kind is fixed once created: promotions name a funder by its kind. */
export const updatePromotionFunderBodySchema = z
  .strictObject({
    name: funderShape.name.optional(),
    contactName: nullableTextSchema(MAX_NAME).optional(),
    phone: bdPhoneSchema.nullable().optional(),
    claimEmail: emailSchema.nullable().optional(),
    cardBinPrefixes: z.array(binPrefixSchema).max(MAX_BINS).optional(),
    acceptsRewardPoints: z.boolean().optional(),
    isActive: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Change at least one field",
  });
export type UpdatePromotionFunderBody = z.input<typeof updatePromotionFunderBodySchema>;

export const promotionFunderListQuerySchema = listQuerySchema({
  sort: ["name", "code", "createdAt"],
  defaultSort: "name",
  filters: {
    kind: z.enum(PROMOTION_FUNDER_KINDS).optional(),
    active: z.enum(["true", "false"]).optional(),
  },
});
export type PromotionFunderListQuery = z.input<typeof promotionFunderListQuerySchema>;

export interface PromotionFunderDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly kind: PromotionFunderKind;
  readonly contactName: string | null;
  readonly phone: string | null;
  readonly claimEmail: string | null;
  readonly cardBinPrefixes: readonly string[];
  readonly acceptsRewardPoints: boolean;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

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
