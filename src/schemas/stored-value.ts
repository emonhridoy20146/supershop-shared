/**
 * Gift cards and customer wallet (MKT-05, 06, POS-23, phase 7): the stored values of their
 * tables and ledgers. Request and response schemas are added by task 7.7. Balances are paisa and
 * change only through their append-only ledgers. Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import {
  idSchema,
  listQuerySchema,
  nullableTextSchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import { COLLECTION_METHODS, type CollectionMethod, type StoreCreditEntryType } from "./customers";
import {
  GIFT_CARD_ACTIONS,
  GIFT_CARD_SOURCES,
  GIFT_CARD_STATUSES,
  WALLET_ADJUST_KINDS,
  type GIFT_CARD_MOVEMENT_KINDS,
  type STORED_VALUE_KINDS,
  type WALLET_MOVEMENT_KINDS,
  type WALLET_TRANSACTION_KINDS,
} from "../constants/stored-value";
export {
  GIFT_CARD_ACTIONS,
  GIFT_CARD_CODE_DIGITS,
  GIFT_CARD_MOVEMENT_KINDS,
  GIFT_CARD_MOVEMENT_KIND_LABELS,
  GIFT_CARD_SOURCES,
  GIFT_CARD_SOURCE_LABELS,
  GIFT_CARD_STATUSES,
  GIFT_CARD_STATUS_LABELS,
  STORED_VALUE_KINDS,
  STORED_VALUE_KIND_LABELS,
  WALLET_ADJUST_KINDS,
  WALLET_MOVEMENT_KINDS,
  WALLET_TRANSACTION_KINDS,
  maskGiftCardCode,
} from "../constants/stored-value";
export type GiftCardStatus = (typeof GIFT_CARD_STATUSES)[number];
export type GiftCardMovementKind = (typeof GIFT_CARD_MOVEMENT_KINDS)[number];
export type WalletMovementKind = (typeof WALLET_MOVEMENT_KINDS)[number];
export type StoredValueKind = (typeof STORED_VALUE_KINDS)[number];
export type GiftCardSource = (typeof GIFT_CARD_SOURCES)[number];
export const giftCardCodeSchema = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{16}$/, { error: "A gift card number has 16 digits" }));

/** Printed card stock (MKT-05): inactive numbers made in a batch, loaded when sold. */
export const createGiftCardBatchBodySchema = z.strictObject({
  id: idSchema,
  count: z.int().min(1).max(1000),
  note: nullableTextSchema(200).default(null),
});

export const sellGiftCardsBodySchema = z
  .strictObject({
    /** The sale document's id (idempotency key). */
    id: idSchema,
    cards: z
      .array(
        z.strictObject({
          /** A printed card's number; null makes a new e-card (its number is returned once). */
          code: giftCardCodeSchema.nullable().default(null),
          amountPaisa: positivePaisaSchema,
        }),
      )
      .min(1)
      .max(20),
    /** The buyer (optional; the card can be given to anyone). */
    customerId: idSchema.nullable().default(null),
    method: z.enum(COLLECTION_METHODS),
    reference: nullableTextSchema(60).default(null),
    notes: nullableTextSchema(300).default(null),
  })
  .refine((body) => body.method === "cash" || body.reference !== null, {
    error: "Give the transaction or approval reference",
    path: ["reference"],
  });

/** A free card (promotional voucher, goodwill): needs `gift_card.manage` and a reason. */
export const issueComplimentaryGiftCardBodySchema = z.strictObject({
  id: idSchema,
  code: giftCardCodeSchema.nullable().default(null),
  amountPaisa: positivePaisaSchema,
  customerId: idSchema.nullable().default(null),
  reason: textSchema(300),
});
export type GiftCardAction = (typeof GIFT_CARD_ACTIONS)[number];
export const giftCardActionBodySchema = z.strictObject({
  action: z.enum(GIFT_CARD_ACTIONS),
  reason: textSchema(300),
});

/** A correction by hand (signed paisa; the balance never goes below zero). */
export const adjustGiftCardBodySchema = z.strictObject({
  id: idSchema,
  amountPaisa: z
    .int()
    .refine((value) => value !== 0, { error: "Enter an amount other than zero" })
    .refine((value) => Math.abs(value) <= 10_000_000_00, { error: "Amount is too large" }),
  reason: textSchema(300),
});

export const giftCardLookupBodySchema = z.strictObject({ code: giftCardCodeSchema });

export const giftCardListQuerySchema = listQuerySchema({
  sort: ["createdAt", "balancePaisa", "expiresOn"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(GIFT_CARD_STATUSES).optional(),
    source: z.enum(GIFT_CARD_SOURCES).optional(),
    customerId: idSchema.optional(),
    batchId: idSchema.optional(),
    /** The last four digits. */
    last4: z
      .string()
      .regex(/^\d{4}$/, { error: "The last four digits" })
      .optional(),
  },
});

export const giftCardEntriesQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {},
});

export interface GiftCardDto {
  readonly id: string;
  readonly maskedCode: string;
  readonly last4: string;
  readonly status: GiftCardStatus;
  readonly source: GiftCardSource | null;
  readonly initialPaisa: number;
  readonly balancePaisa: number;
  readonly expiresOn: string | null;
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly batchId: string | null;
  readonly soldAt: string | null;
  readonly soldBranch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly blockedReason: string | null;
  readonly createdAt: string;
}

export interface GiftCardEntryDto {
  readonly id: string;
  readonly kind: GiftCardMovementKind;
  readonly amountPaisa: number;
  readonly balanceAfterPaisa: number;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly businessDate: string;
  readonly ref: { readonly type: string; readonly id: string } | null;
  readonly note: string | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

export interface GiftCardBatchDto {
  readonly id: string;
  readonly count: number;
  readonly note: string | null;
  /** The full numbers, given once for printing (only their hashes are kept). */
  readonly codes: readonly string[] | null;
  readonly createdAt: string;
}

export interface GiftCardSaleDto {
  readonly id: string;
  readonly number: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly businessDate: string;
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly method: CollectionMethod | null;
  readonly amountPaisa: number;
  readonly reference: string | null;
  readonly source: GiftCardSource;
  readonly reason: string | null;
  readonly cards: readonly {
    readonly id: string;
    readonly maskedCode: string;
    readonly amountPaisa: number;
    readonly expiresOn: string | null;
    /** The number of a new e-card, only in the answer that made it. */
    readonly code: string | null;
  }[];
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

/** What a balance check shows (staff and the public check). */
export interface GiftCardBalanceDto {
  readonly maskedCode: string;
  readonly status: GiftCardStatus;
  readonly balancePaisa: number;
  readonly expiresOn: string | null;
}
export type WalletTransactionKind = (typeof WALLET_TRANSACTION_KINDS)[number];

export const walletTopupBodySchema = z
  .strictObject({
    id: idSchema,
    customerId: idSchema,
    method: z.enum(COLLECTION_METHODS),
    amountPaisa: positivePaisaSchema,
    reference: nullableTextSchema(60).default(null),
    notes: nullableTextSchema(300).default(null),
  })
  .refine((body) => body.method === "cash" || body.reference !== null, {
    error: "Give the transaction or approval reference",
    path: ["reference"],
  });

/** Money paid back out of the wallet (closing it, a complaint): needs `wallet.adjust`. */
export const walletWithdrawBodySchema = z
  .strictObject({
    id: idSchema,
    customerId: idSchema,
    method: z.enum(COLLECTION_METHODS),
    amountPaisa: positivePaisaSchema,
    reference: nullableTextSchema(60).default(null),
    reason: textSchema(300),
  })
  .refine((body) => body.method === "cash" || body.reference !== null, {
    error: "Give the transaction reference of the payout",
    path: ["reference"],
  });
export const walletAdjustBodySchema = z
  .strictObject({
    id: idSchema,
    customerId: idSchema,
    /** Cashback adds (a marketing cost); adjust corrects either way. */
    kind: z.enum(WALLET_ADJUST_KINDS),
    amountPaisa: z
      .int()
      .refine((value) => value !== 0, { error: "Enter an amount other than zero" })
      .refine((value) => Math.abs(value) <= 10_000_000_00, { error: "Amount is too large" }),
    reason: textSchema(300),
  })
  .refine((body) => body.kind !== "cashback" || body.amountPaisa > 0, {
    error: "Cashback adds to the wallet",
    path: ["amountPaisa"],
  });

export const walletEntriesQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {},
});

export interface WalletDto {
  readonly customer: { readonly id: string; readonly name: string };
  readonly balancePaisa: number;
  /** `payments.walletMaxBalancePaisa`: top-ups beyond it are refused. */
  readonly maxBalancePaisa: number;
}

export interface WalletEntryDto {
  readonly id: string;
  readonly type: StoreCreditEntryType;
  readonly amountPaisa: number;
  readonly balanceAfterPaisa: number;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly businessDate: string;
  readonly ref: { readonly type: string; readonly id: string } | null;
  readonly note: string | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

export interface WalletTransactionDto {
  readonly id: string;
  readonly number: string;
  readonly kind: WalletTransactionKind;
  readonly customer: { readonly id: string; readonly name: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly businessDate: string;
  readonly method: CollectionMethod;
  readonly amountPaisa: number;
  readonly reference: string | null;
  readonly note: string | null;
  readonly balanceAfterPaisa: number;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}
