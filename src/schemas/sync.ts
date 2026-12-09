/**
 * Desktop POS sync (task 9.1, docs/08-offline-sync.md, D-252): terminal registration, the change
 * feed the terminal pulls, and the documents it pushes. Money is integer paisa and quantities
 * integer milli-units in every payload, as everywhere else.
 */
import { z } from "zod";
import {
  OFFLINE_APPROVAL_METHODS,
  REGISTRATION_CODE_PATTERN,
  SYNC_FLAG_KINDS,
  SYNC_FLAG_STATUSES,
  SYNC_DOCUMENT_TYPES,
  SYNC_PAGE_DEFAULT,
  SYNC_PAGE_MAX,
  SYNC_PUSH_MAX_DOCUMENTS,
  STORED_VALUE_HOLD_METHODS,
  type OfflineApprovalMethod,
  type StoredValueHoldMethod,
  type SyncDocumentType,
  type SyncFlagKind,
  type SyncFlagStatus,
  type SyncRejectReason,
  type SyncResultStatus,
} from "../constants/sync";
import { canonicalJson } from "../pricing/hash";
import type {
  PricingCoupon,
  PricingPromotion,
  PricingRules,
  DiscountLimits,
} from "../pricing/types";
import type { ScaleBarcodeFormat } from "../barcode";
import type {
  CustomerDisplaySettingsDto,
  PaymentSettingsDto,
  ReceiptSettingsDto,
} from "../settings";
import {
  dateRangeQueryShape,
  idSchema,
  instantSchema,
  listQuerySchema,
  nullableTextSchema,
  positivePaisaSchema,
  textSchema,
} from "./common";
import { giftCardCodeSchema } from "./stored-value";
import { createCustomerBodySchema, createCustomerPaymentBodySchema } from "./customers";
import { guardianSchema } from "./privacy";
import {
  cashMovementBodySchema,
  closeShiftBodySchema,
  createSaleBodySchema,
  createSaleReturnBodySchema,
  openShiftBodySchema,
  recordPosEventsBodySchema,
  voidSaleBodySchema,
  type PosCatalogItemDto,
  type PosChangeCreditSettingsDto,
  type ReceiptDto,
} from "./sales";
import { OVERRIDE_TYPES } from "../constants/sales";

export * from "../constants/sync";

// ---------------------------------------------------------------------------------------------
// Registration (docs/08 §2)

/** The app's version, `major.minor.patch` (DSK-07 compares it with the server's minimum). */
export const appVersionSchema = z
  .string()
  .regex(/^\d{1,4}\.\d{1,4}\.\d{1,6}$/, { error: "Use major.minor.patch" });

export const registerTerminalBodySchema = z.strictObject({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(REGISTRATION_CODE_PATTERN, { error: "Enter the 8-character code from the back office" }),
  /** The computer's name, shown in the back office. */
  deviceName: textSchema(80),
  appVersion: appVersionSchema,
});
export type RegisterTerminalBody = z.input<typeof registerTerminalBodySchema>;

export interface RegisterTerminalDto {
  readonly terminal: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  /** Shown once; the app keeps it in Electron `safeStorage`. Starts with `DEVICE_KEY_PREFIX`. */
  readonly deviceKey: string;
  readonly serverTime: string;
  readonly minAppVersion: string | null;
}

/** A one-time code a manager reads out to the counter (valid 15 minutes). */
export interface TerminalRegistrationCodeDto {
  readonly terminalId: string;
  /** `ABCD-EFGH`, shown once. */
  readonly code: string;
  readonly expiresAt: string;
}

export const registrationCodeBodySchema = z.strictObject({
  /**
   * The counter still has documents it has not sent: re-registering loses them unless they were
   * exported first (docs/08 §7). Needed, with a reason, when the counter reported unsent ones.
   */
  force: z.boolean().default(false),
  reason: nullableTextSchema(300).default(null),
});
export type RegistrationCodeBody = z.input<typeof registrationCodeBodySchema>;

export const revokeTerminalKeyBodySchema = z.strictObject({
  reason: textSchema(300),
  force: z.boolean().default(false),
});
export type RevokeTerminalKeyBody = z.input<typeof revokeTerminalKeyBodySchema>;

// ---------------------------------------------------------------------------------------------
// Pull (docs/08 §4)

export const syncChangesQuerySchema = z.strictObject({
  since: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  limit: z.coerce.number().int().min(1).max(SYNC_PAGE_MAX).default(SYNC_PAGE_DEFAULT),
  /**
   * The business day the terminal last refreshed its whole catalog on. When the server's day is
   * another, the answer says `catalogRefresh` (dated prices and promotions move with the day).
   */
  catalogDay: z.iso.date().optional(),
});
export type SyncChangesQuery = z.input<typeof syncChangesQuerySchema>;

/** Branch-wide parts of the POS catalog the till keeps (the `PosCatalogDto` minus the items). */
export interface SyncMetaDto {
  readonly branch: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly address: string | null;
    readonly phone: string | null;
  };
  readonly terminal: { readonly id: string; readonly code: string; readonly name: string };
  /** What an offline receipt prints at the top (Mushak-6.3 heading, the shop). */
  readonly header: Pick<ReceiptDto, "business" | "branch" | "mushak">;
  /** VAT, rounding and loyalty rules; each user's discount limits come with the user. */
  readonly rules: PricingRules;
  readonly payments: PaymentSettingsDto;
  readonly receipt: ReceiptSettingsDto;
  readonly display: CustomerDisplaySettingsDto;
  readonly scaleFormats: readonly ScaleBarcodeFormat[];
  readonly changeCredit: PosChangeCreditSettingsDto;
  /** The counter's invoice series (docs/08 §3: numbered on the till, mirrored to the server). */
  readonly invoiceSeries: {
    readonly prefix: string;
    readonly branchCode: string;
    readonly terminalCode: string;
    readonly padding: number;
    readonly fiscalYearStartMonth: number;
    /** The next number per fiscal-year code the server has seen (`{"2627": 41}`). */
    readonly nextByFiscalYear: Readonly<Record<string, number>>;
  };
  /** docs/07 §8.8: the offline credit cap per customer. */
  readonly offlineCreditCapPaisa: number;
  /** `sales.offlineMaxAgeHours`: after this an unsent bill is shown as late. */
  readonly offlineMaxAgeHours: number;
  /** Idle minutes before the till locks (06 §11: 5). */
  readonly idleLockMinutes: number;
  readonly minAppVersion: string | null;
}

/** A user of the branch as the till needs them (06 §11: no password hash, only the PIN verifier). */
export interface SyncUserRow {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly isActive: boolean;
  /** False once the user no longer works at this branch: the till forgets them. */
  readonly atBranch: boolean;
  readonly roleKeys: readonly string[];
  readonly roleNames: readonly string[];
  readonly permissions: readonly string[];
  readonly discountLimits: DiscountLimits;
  /** argon2id of the PIN, null when the user has none (cannot unlock the till). */
  readonly pinVerifier: string | null;
  /** AUTH-17: SHA-256 of the supervisor card's number, null when no card is enrolled. */
  readonly cardVerifier: string | null;
  readonly version: number;
}

/** A customer as the till needs them (docs/08 §3). */
export interface SyncCustomerRow {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly phone: string | null;
  readonly email: string | null;
  readonly isActive: boolean;
  readonly groupId: string | null;
  readonly groupName: string | null;
  readonly pointsBalance: number;
  readonly storeCreditPaisa: number;
  /** How the server would price this customer today (purchase-limit history left out). */
  readonly pricing: {
    readonly groupId: string | null;
    readonly groupDiscountBp: number | null;
    readonly tierId: string | null;
    readonly earnMultiplierBp: number | null;
    readonly earnsPoints: boolean;
    readonly priceListId: string | null;
  };
  /** Null = no credit account. */
  readonly credit: {
    readonly status: "active" | "hold" | "blocked";
    readonly limitPaisa: number;
    readonly balancePaisa: number;
    readonly heldPaisa: number;
    /** What the server allowed at the last sync (limit − balance − holds), never negative. */
    readonly availablePaisa: number;
    readonly overdue: boolean;
    /** False where the account may not buy at this branch or counter (CRD-14). */
    readonly usableHere: boolean;
  } | null;
  readonly version: number;
}

export interface SyncStockRow {
  readonly variantId: string;
  readonly onHandMilli: number;
  readonly version: number;
}

export interface SyncChangesDto {
  readonly since: number;
  /** Store this after applying the page in one transaction (docs/08 §4). */
  readonly nextSince: number;
  readonly hasMore: boolean;
  readonly serverTime: string;
  /** The server's business day: a terminal whose `catalogDay` differs refreshes its catalog. */
  readonly businessDate: string;
  /** True when the whole catalog must be read again (`GET /sync/catalog`). */
  readonly catalogRefresh: boolean;
  /** Set when anything branch-wide changed (always on the first page from 0). */
  readonly meta: SyncMetaDto | null;
  readonly items: readonly PosCatalogItemDto[];
  /** Variants no longer sellable here (unlisted, blocked, removed): the till drops them. */
  readonly removedItems: readonly string[];
  /** Replace-all when set: every promotion running now or within the look-ahead. */
  readonly promotions: readonly PricingPromotion[] | null;
  readonly coupons: readonly SyncCouponRow[];
  readonly customers: readonly SyncCustomerRow[];
  readonly users: readonly SyncUserRow[];
  readonly stock: readonly SyncStockRow[];
  /** DSK-07: below this the till asks to update and stops selling. */
  readonly minAppVersion: string | null;
}

/** A coupon as the engine sees it without a customer; the server checks usage again. */
export interface SyncCouponRow {
  readonly code: string;
  /** False once the coupon is used up, expired or switched off: the till forgets it. */
  readonly live: boolean;
  /** Only this customer may use it (MKT-08). */
  readonly customerId: string | null;
  readonly maxUsesPerCustomer: number | null;
  readonly coupon: PricingCoupon | null;
  readonly version: number;
}

export const syncCatalogQuerySchema = z.strictObject({
  /** The last variant id of the previous page (ids are UUIDv7, ordered). */
  after: idSchema.optional(),
  limit: z.coerce.number().int().min(1).max(SYNC_PAGE_MAX).default(500),
});
export type SyncCatalogQuery = z.input<typeof syncCatalogQuerySchema>;

export interface SyncCatalogPageDto {
  readonly businessDate: string;
  /** On the first page: the branch-wide settings and the counter's own name and series. */
  readonly meta: SyncMetaDto | null;
  readonly items: readonly PosCatalogItemDto[];
  readonly promotions: readonly PricingPromotion[];
  /** Null on the last page. */
  readonly nextAfter: string | null;
}

// ---------------------------------------------------------------------------------------------
// Push (docs/08 §5)

/** AUTH-17 / 9.E1: an approval given at an offline counter (checked there against the verifier). */
export const offlineOverridePayloadSchema = z.strictObject({
  id: idSchema,
  type: z.enum(OVERRIDE_TYPES),
  approverId: idSchema,
  method: z.enum(OFFLINE_APPROVAL_METHODS),
  reason: textSchema(300),
  details: z.record(z.string(), z.unknown()).default({}),
});
export type OfflineOverridePayload = z.input<typeof offlineOverridePayloadSchema>;

/** `INV-DH-D1-2627-000123`-like: the counter numbers its own invoices (docs/08 §3). */
export const invoiceNoSchema = z
  .string()
  .regex(/^[A-Z0-9]{1,12}(?:-[A-Z0-9]{1,12}){1,5}$/, { error: "Not an invoice number" });

// D-254: gift card and wallet holds of a desktop counter ---------------------------------------

/**
 * `POST /sync/holds`: while online, the counter takes the amount a gift card or the customer's
 * wallet pays off its spendable balance before the sale commits. The sale then names the hold.
 */
export const storedValueHoldBodySchema = z
  .strictObject({
    /** Made by the counter: a retry with the same id is the same hold. */
    id: idSchema,
    /** The sale the counter will write with this hold. */
    saleId: idSchema,
    cashierId: idSchema,
    method: z.enum(STORED_VALUE_HOLD_METHODS),
    /** The card's 16-digit number (gift cards); the counter never keeps it. */
    giftCardCode: giftCardCodeSchema.nullable().default(null),
    /** The customer whose wallet pays (store credit). */
    customerId: idSchema.nullable().default(null),
    amountPaisa: positivePaisaSchema,
  })
  .refine(
    (body) =>
      body.method === "gift_card"
        ? body.giftCardCode !== null && body.customerId === null
        : body.customerId !== null && body.giftCardCode === null,
    { error: "A gift card hold names the card; a wallet hold names the customer" },
  );
export type StoredValueHoldBody = z.input<typeof storedValueHoldBodySchema>;

export interface StoredValueHoldDto {
  readonly id: string;
  readonly method: StoredValueHoldMethod;
  readonly amountPaisa: number;
  /** What the receipt shows: the masked card (`•••• 1234`) or "Wallet". */
  readonly reference: string;
  /** What is left to spend once this hold is taken. */
  readonly availableAfterPaisa: number;
}

/** `POST /sync/gift-cards/balance`: the counter checks a card before it takes a hold. */
export const syncGiftCardBalanceBodySchema = z.strictObject({ code: giftCardCodeSchema });

/** The sale's payment that a hold pays (the payment's index in `body.payments`). */
export const saleHoldSchema = z.strictObject({
  paymentIndex: z.int().min(0).max(49),
  holdId: idSchema,
});

const documentBase = {
  id: idSchema,
  /** When it happened, on the server's clock (the counter's clock corrected by its offset). */
  createdAt: instantSchema,
  /** Who did it at the counter (signed in with their own login or PIN). */
  cashierId: idSchema,
  /** HMAC-SHA256 (hex) of `syncSigningInput(document)` with the device key. */
  signature: z.string().regex(/^[0-9a-f]{64}$/, { error: "Not a signature" }),
};

export const syncDocumentSchema = z.discriminatedUnion("docType", [
  z.strictObject({
    ...documentBase,
    docType: z.literal("override"),
    payload: offlineOverridePayloadSchema,
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("shift_open"),
    payload: openShiftBodySchema,
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("cash_movement"),
    payload: z.strictObject({ shiftId: idSchema, body: cashMovementBodySchema }),
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("customer"),
    payload: createCustomerBodySchema,
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("loyalty_enrolment"),
    payload: z.strictObject({
      customerId: idSchema,
      guardian: guardianSchema.nullable().default(null),
    }),
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("sale"),
    payload: z.strictObject({
      invoiceNo: invoiceNoSchema,
      /** The counter's shift the bill was sold in (its cashier may have had another open). */
      shiftId: idSchema.optional(),
      body: createSaleBodySchema,
      /** D-254: the gift card and wallet payments, each paid by a hold the counter took. */
      holds: z.array(saleHoldSchema).max(50).optional(),
    }),
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("sale_return"),
    payload: z.strictObject({
      saleId: idSchema,
      shiftId: idSchema.optional(),
      body: createSaleReturnBodySchema,
    }),
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("sale_void"),
    payload: z.strictObject({
      saleId: idSchema,
      shiftId: idSchema.optional(),
      body: voidSaleBodySchema,
    }),
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("customer_payment"),
    payload: createCustomerPaymentBodySchema,
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("pos_events"),
    payload: recordPosEventsBodySchema,
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("shift_close"),
    payload: z.strictObject({ shiftId: idSchema, body: closeShiftBodySchema }),
  }),
  z.strictObject({
    ...documentBase,
    docType: z.literal("stored_value_release"),
    /** D-254: a hold the counter took and did not use (the bill was changed or cancelled). */
    payload: z.strictObject({
      holdId: idSchema,
      method: z.enum(STORED_VALUE_HOLD_METHODS),
      amountPaisa: positivePaisaSchema,
    }),
  }),
]);
export type SyncDocument = z.input<typeof syncDocumentSchema>;
export type ParsedSyncDocument = z.output<typeof syncDocumentSchema>;

/**
 * What the device key signs: the document without its signature, as canonical JSON (sorted
 * keys). The till signs the payload exactly as it stored it; the server checks the input it
 * received, before defaults are applied.
 */
export function syncSigningInput(document: {
  readonly id: string;
  readonly docType: string;
  readonly createdAt: string;
  readonly cashierId: string;
  readonly payload: unknown;
}): string {
  return canonicalJson({
    id: document.id,
    docType: document.docType,
    createdAt: document.createdAt,
    cashierId: document.cashierId,
    payload: document.payload,
  });
}

/** The counter's own state, reported with every push (docs/08 §7, shown in the back office). */
export const terminalStatusSchema = z.strictObject({
  appVersion: z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,6}$/),
  unsentCount: z.int().min(0).max(10_000_000),
  oldestUnsentAt: instantSchema.nullable(),
  /** Server time − counter time, in ms, as the counter last measured it. */
  clockOffsetMs: z
    .int()
    .min(-366 * 86_400_000)
    .max(366 * 86_400_000),
  /** The documents refused and still on the counter's "Sync problems" screen. */
  rejectedCount: z.int().min(0).max(10_000_000).default(0),
});
export type TerminalStatus = z.input<typeof terminalStatusSchema>;

export const syncPushBodySchema = z.strictObject({
  documents: z.array(z.unknown()).max(SYNC_PUSH_MAX_DOCUMENTS),
  status: terminalStatusSchema,
});
export type SyncPushBody = z.input<typeof syncPushBodySchema>;

export interface SyncPushResultDto {
  readonly id: string;
  readonly docType: SyncDocumentType | null;
  readonly status: SyncResultStatus;
  readonly reason: SyncRejectReason | null;
  readonly message: string | null;
  /** A business rule the server gave as the reason (`refused`). */
  readonly rule: string | null;
  /** The server's number for the document (shift, return, payment), when it has one. */
  readonly number: string | null;
  /** A customer made offline matched to an existing one (docs/08 §6): use `customerId`. */
  readonly customerId: string | null;
  /** Review flags raised for it. */
  readonly flags: readonly SyncFlagKind[];
}

export interface SyncPushDto {
  readonly results: readonly SyncPushResultDto[];
  /**
   * The documents after a transient failure are left unanswered (order matters): the counter
   * sends them again. Null when every document has an answer.
   */
  readonly stoppedAt: string | null;
  readonly serverTime: string;
}

/** `GET /sync/time`: for the clock offset (docs/08 §6) and the minimum version (DSK-07). */
export interface SyncHelloDto {
  readonly serverTime: string;
  readonly terminal: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly active: boolean;
  readonly minAppVersion: string | null;
}

/** A document refused by the server, uploaded from the counter's signed export (docs/08 §7). */
export const unsentExportBodySchema = z.strictObject({
  terminalId: idSchema,
  exportedAt: instantSchema,
  documents: z.array(z.unknown()).min(1).max(20_000),
  /** HMAC-SHA256 (hex) of `unsentExportSigningInput()` with the device key. */
  signature: z.string().regex(/^[0-9a-f]{64}$/),
});
export type UnsentExportBody = z.input<typeof unsentExportBodySchema>;

export function unsentExportSigningInput(file: {
  readonly terminalId: string;
  readonly exportedAt: string;
  readonly documents: readonly unknown[];
}): string {
  return canonicalJson({
    terminalId: file.terminalId,
    exportedAt: file.exportedAt,
    documents: file.documents,
  });
}

// ---------------------------------------------------------------------------------------------
// Back office (task 9.10): terminals' sync state and the review-flag queue

export interface TerminalSyncDto {
  readonly terminalId: string;
  readonly code: string;
  readonly name: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly isActive: boolean;
  readonly registered: boolean;
  readonly deviceName: string | null;
  readonly registeredAt: string | null;
  readonly lastSeenAt: string | null;
  readonly lastSyncAt: string | null;
  readonly lastPushAt: string | null;
  readonly appVersion: string | null;
  readonly unsentCount: number | null;
  readonly oldestUnsentAt: string | null;
  readonly rejectedCount: number | null;
  readonly clockOffsetMs: number | null;
  /** The code issued and not yet used, with its expiry (never the code itself). */
  readonly pendingCodeExpiresAt: string | null;
  readonly openFlags: number;
  /** ok | warn (unsent > 24 h, clock off, outdated) | alert (refused documents, unsent > 7 days). */
  readonly health: "ok" | "warn" | "alert" | "unregistered";
}

export const syncFlagListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: {
    ...dateRangeQueryShape,
    status: z.enum([...SYNC_FLAG_STATUSES, "all"]).default("open"),
    kind: z.enum(SYNC_FLAG_KINDS).optional(),
    branchId: idSchema.optional(),
    terminalId: idSchema.optional(),
    docType: z.enum(SYNC_DOCUMENT_TYPES).optional(),
  },
});
export type SyncFlagListQuery = z.input<typeof syncFlagListQuerySchema>;

export interface SyncFlagDto {
  readonly id: string;
  readonly kind: SyncFlagKind;
  readonly status: SyncFlagStatus;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  readonly terminal: { readonly id: string; readonly code: string; readonly name: string };
  readonly docType: SyncDocumentType;
  readonly docId: string;
  /** The sale's invoice number, a shift's or return's number, when there is one. */
  readonly docRef: string | null;
  readonly cashier: { readonly id: string; readonly name: string } | null;
  readonly message: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly documentAt: string;
  readonly createdAt: string;
  readonly resolvedAt: string | null;
  readonly resolvedBy: { readonly id: string; readonly name: string } | null;
  readonly resolution: string | null;
}

export const resolveSyncFlagBodySchema = z.strictObject({ note: textSchema(500) });
export type ResolveSyncFlagBody = z.input<typeof resolveSyncFlagBodySchema>;

export const resolveSyncFlagsBodySchema = z.strictObject({
  ids: z.array(idSchema).min(1).max(200),
  note: textSchema(500),
});
export type ResolveSyncFlagsBody = z.input<typeof resolveSyncFlagsBodySchema>;

export type { OfflineApprovalMethod };

/** docs/08 §7: deactivating a counter with unsent documents needs `force` (after an export). */
export const deactivateTerminalBodySchema = z.strictObject({
  reason: textSchema(300),
  force: z.boolean().default(false),
});
export type DeactivateTerminalBody = z.input<typeof deactivateTerminalBodySchema>;
