/**
 * Typed settings (docs/03-database.md `settings`). The API validates every stored value with the
 * schema here; clients read the same definitions to render the settings screens.
 *
 * The seed writes each default as a global row, so later changes to a default in code never
 * silently change a running shop. Values whose definition allows it can be overridden per
 * branch. Keys are never renamed; add new ones in the task that needs them.
 */
import { z } from "zod";
import { ROLES, type Role } from "./roles";
import { SESSION_CLIENTS } from "./schemas/session-clients";
import { COUNTER_PAYMENT_METHODS, type PAYMENT_METHODS } from "./pricing/constants";
import { farmGradeFactorsSchema } from "./schemas/farm";
import { COURIER_ALLOWABLE_REASONS } from "./schemas/catalog";
import { BD_DISTRICTS } from "./bd-address";
import { courierRiskConfigSchema } from "./schemas/courier-locations";
import {
  COURIER_PROVIDERS,
  PAYMENT_GATEWAYS,
  type CourierProvider,
  type PaymentGateway,
} from "./schemas/integrations";
import { DELIVERY_PROOF_MODES } from "./schemas/orders";
import { bdPhoneSchema } from "./schemas/common";
import { CREDIT_ACCOUNT_TYPES } from "./schemas/customers";
import {
  banglaQrMerchantSchema,
  payLinkChannelsSchema,
  type BanglaQrMerchant,
  type PayLinkChannel,
} from "./schemas/online-payments";
import { repaymentBankAccountSchema, type RepaymentBankAccount } from "./schemas/credit-repayments";
import { railLimitsSchema } from "./schemas/payment-batches";
import { matchToleranceSchema } from "./schemas/supplier-bills";
import { dockConfigSchema } from "./schemas/supplier-collaboration";
import { coldMonitoringConfigSchema, dispatchCheckConfigSchema } from "./schemas/cold-chain";
import {
  DEFAULT_TICKET_SLA,
  STATUTORY_RESPONSE_MAX_HOURS,
  ticketSlaSchema,
} from "./schemas/service";
import { DEFAULT_DARK_STORE_SLA, darkStoreSlaSchema } from "./schemas/dark-store";
import { RIDER_TRIP_MAX_STOPS } from "./schemas/rider-trips";
import { DEFAULT_PROMO_SEND_WINDOW, sendWindowSchema } from "./schemas/send-window";
import { productionPlanningConfigSchema } from "./schemas/production";
import {
  assortmentRulesSchema,
  supplierScoreWeightsSchema,
  forecastingConfigSchema,
} from "./schemas/analytics";

/** ৳100,000: the highest "least repayment" that can be set. */
const MAX_REPAYMENT_MIN_PAISA = 10_000_000;
/** A failed auto-debit is tried on at most this many later days of the month. */
const MAX_AUTO_DEBIT_RETRIES = 10;
/** D-232: limits of the back-office allow-list and of per-role session lifetimes. */
const IP_ALLOWLIST_MAX = 100;
const SESSION_IDLE_MIN = 5;
const SESSION_ABSOLUTE_MIN = 60;
/** Staff sessions: 12 hours idle, 7 days in all (docs/06 §2); a role may only shorten them. */
const STAFF_IDLE_MAX = 720;
const STAFF_ABSOLUTE_MAX = 10_080;
const PRIVILEGED_IDLE_MINUTES = 240;
const PRIVILEGED_ABSOLUTE_MINUTES = 4320;
const PRIVILEGED_SESSION_ROLES = [
  "owner",
  "accountant",
  "hr",
  "auditor",
  "system_admin",
] as const satisfies readonly Role[];

export type SettingGroup =
  | "sales"
  | "credit"
  | "pos"
  | "purchasing"
  | "inventory"
  | "loyalty"
  | "receipt"
  | "payments"
  | "display"
  | "sms"
  | "online"
  | "hr"
  | "pharmacy"
  | "assistant"
  | "security";

/** Methods that take an account the customer pays into: merchant number, bank or card terminal. */
export const PAYMENT_ACCOUNT_METHODS = [
  "bkash",
  "nagad",
  "rocket",
  "card",
  "bangla_qr",
  "bank",
] as const satisfies readonly (typeof PAYMENT_METHODS)[number][];
export type PaymentAccountMethod = (typeof PAYMENT_ACCOUNT_METHODS)[number];

/** A merchant number, bank account or card terminal shown at the counter (ORG-07). */
export const paymentAccountSchema = z.strictObject({
  method: z.enum(PAYMENT_ACCOUNT_METHODS),
  label: z.string().trim().min(1).max(60),
  /** Merchant wallet number, bank account number or terminal id as printed for customers. */
  number: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z][0-9A-Za-z -]{2,39}$/, {
      error: "Use 3–40 letters, digits, spaces or dashes",
    }),
});
export type PaymentAccount = z.output<typeof paymentAccountSchema>;

export interface SettingDefinition<S extends z.ZodType = z.ZodType> {
  readonly label: string;
  readonly description: string;
  readonly group: SettingGroup;
  /** A branch may override the global value. */
  readonly branchOverride: boolean;
  readonly schema: S;
  readonly defaultValue: z.output<S>;
  /** Only the owner may change it (a control over the owner's own powers, D-272). */
  readonly ownerOnly?: boolean;
}

function define<S extends z.ZodType>(definition: SettingDefinition<S>): SettingDefinition<S> {
  return definition;
}

export const SETTING_DEFINITIONS = {
  "sales.cashRoundingStepPaisa": define({
    label: "Cash rounding step",
    description:
      "Cash bills are rounded half-up to this step; the difference is shown as its own line.",
    group: "sales",
    branchOverride: true,
    schema: z.union([z.literal(1), z.literal(50), z.literal(100), z.literal(500), z.literal(1000)]),
    defaultValue: 100,
  }),
  "sales.allowNegativeStock": define({
    label: "Allow selling below zero stock at the POS",
    description:
      "Keeps the queue moving when stock entry lags; every such sale is flagged for review.",
    group: "sales",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "sales.buyerDetailsThresholdPaisa": define({
    label: "Buyer details above",
    description:
      "Tax invoices above this total must carry the buyer's name and address, and the BIN of a registered buyer (POS-32, Mushak-6.3).",
    group: "sales",
    branchOverride: false,
    schema: z.int().min(0).max(100_000_000_000),
    defaultValue: 2_500_000,
  }),
  "sales.offlineMaxAgeHours": define({
    label: "Offline bills accepted for (hours)",
    description:
      "A bill the web POS queued while offline is accepted up to this many hours after it was made (POS-28); older uploads go to a manager.",
    group: "sales",
    branchOverride: true,
    schema: z.int().min(1).max(168),
    defaultValue: 24,
  }),
  "sales.returnWindowDays": define({
    label: "Return window (days)",
    description: "Returns after this many days need a manager PIN.",
    group: "sales",
    branchOverride: true,
    schema: z.int().min(0).max(365),
    defaultValue: 7,
  }),
  "credit.overrideCeilingBp": define({
    label: "Credit override ceiling",
    description:
      "A manager may approve a credit sale up to the limit plus this share of it (basis points).",
    group: "credit",
    branchOverride: false,
    schema: z.int().min(0).max(10_000),
    defaultValue: 1000,
  }),
  "online.enabled": define({
    label: "Take online orders",
    description: "The branch shows on the storefront and takes orders (ONL-01).",
    group: "online",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "online.courierAllowedHazards": define({
    label: "Courier may carry",
    description:
      "Liquid, glass, chilled or frozen items are kept out of courier shipments (CAT-23) unless allowed here, e.g. with a cold-chain courier. Items marked not courier-safe never go.",
    group: "online",
    branchOverride: true,
    schema: z.array(z.enum(COURIER_ALLOWABLE_REASONS)).max(COURIER_ALLOWABLE_REASONS.length),
    defaultValue: [],
  }),
  "online.pickupEnabled": define({
    label: "Pickup from the store",
    description: "Customers may collect online orders at the branch (ONL-02).",
    group: "online",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "online.stockBufferMilli": define({
    label: "Online stock safety buffer",
    description:
      "Kept back from what the storefront offers, per product, so the shelf does not run out under an online order (ONL-04). In base units × 1000.",
    group: "online",
    branchOverride: true,
    schema: z.int().min(0).max(1_000_000),
    defaultValue: 1_000,
  }),
  "online.lowStockMilli": define({
    label: '"Only a few left" from',
    description:
      "The storefront says how many are left at or below this quantity (base units × 1000).",
    group: "online",
    branchOverride: true,
    schema: z.int().min(0).max(1_000_000),
    defaultValue: 5_000,
  }),
  "online.problemWindowHours": define({
    label: "Report a problem within (hours)",
    description:
      "ONL-24 (D-207): how long after delivery a customer can report a problem with an order.",
    group: "online",
    branchOverride: true,
    schema: z.int().min(1).max(720),
    defaultValue: 72,
  }),
  "online.freshProblemWindowHours": define({
    label: "Report a problem with fresh goods within (hours)",
    description:
      "ONL-24 (D-207): the shorter window for fresh goods — products with a shelf life up to the next setting.",
    group: "online",
    branchOverride: true,
    schema: z.int().min(1).max(168),
    defaultValue: 24,
  }),
  "online.whatsappIntakeBranchId": define({
    label: "WhatsApp orders go to branch",
    description:
      "ONL-26 (D-208): the branch a new WhatsApp conversation goes to when the customer has not ordered before; otherwise it goes to the branch of their last order. Empty: the first branch that takes online orders.",
    group: "online",
    branchOverride: false,
    schema: z.uuidv7().nullable(),
    defaultValue: null as string | null,
  }),
  "online.whatsappAutoReply": define({
    label: "WhatsApp automatic first reply",
    description:
      "ONL-26 (D-208): sent once when a customer starts a new WhatsApp conversation. Empty: none.",
    group: "online",
    branchOverride: true,
    schema: z.string().trim().max(1000),
    defaultValue:
      "Thank you for your message. An agent will reply shortly with your order." as string,
  }),
  "online.freshShelfLifeDays": define({
    label: "Fresh goods: shelf life up to (days)",
    description:
      "ONL-24 (D-207): products with a shelf life of this many days or fewer count as fresh for problem reports.",
    group: "online",
    branchOverride: false,
    schema: z.int().min(1).max(60),
    defaultValue: 7,
  }),
  "online.delayGraceMinutes": define({
    label: "Tell the customer an order is late after (minutes)",
    description:
      "When an order is this many minutes past its expected time and not delivered, the customer gets an SMS with a new time and the branch is alerted (ONL-20).",
    group: "online",
    branchOverride: true,
    schema: z.int().min(0).max(1440),
    defaultValue: 15,
  }),
  "online.delayExtendMinutes": define({
    label: "New expected time after a delay (minutes)",
    description: "How far the expected time moves when a late order is announced (ONL-20).",
    group: "online",
    branchOverride: true,
    schema: z.int().min(15).max(1440),
    defaultValue: 60,
  }),
  "online.handoverHours": define({
    label: "Hand over to delivery within (hours)",
    description:
      "Digital Commerce Guidelines: an order is handed to delivery within this many hours of being placed; later orders are flagged (ONL-33).",
    group: "online",
    branchOverride: false,
    schema: z.int().min(1).max(240),
    defaultValue: 48,
  }),
  "online.deliveryDaysLocal": define({
    label: "Deliver within (days, same city)",
    description: "Digital Commerce Guidelines: delivery deadline in the shop's own area (ONL-33).",
    group: "online",
    branchOverride: false,
    schema: z.int().min(1).max(30),
    defaultValue: 5,
  }),
  "online.deliveryDaysOther": define({
    label: "Deliver within (days, other districts)",
    description:
      "Digital Commerce Guidelines: delivery deadline to another district (courier, ONL-18) (ONL-33).",
    group: "online",
    branchOverride: false,
    schema: z.int().min(1).max(60),
    defaultValue: 10,
  }),
  "online.courierRiskCheck": define({
    label: "Customer phone risk check before COD parcels",
    description:
      "INT-13 (D-215): before a cash-on-delivery parcel is booked, the customer's phone is checked with eCourier (when set up). A record below the threshold is high risk: booking it needs the courier.risk.override permission.",
    group: "online",
    branchOverride: true,
    schema: courierRiskConfigSchema,
    defaultValue: { enabled: true, highBelowBp: 6000, minParcels: 3, reuseHours: 24 },
  }),
  "online.couriers": define({
    label: "Couriers for out-of-area orders",
    description:
      "ONL-18, INT-03 (D-171): couriers this branch ships with, first one preferred. Empty: no orders outside the delivery zones. A courier also needs its keys on the server.",
    group: "online",
    branchOverride: true,
    schema: z
      .array(z.enum(COURIER_PROVIDERS))
      .max(COURIER_PROVIDERS.length)
      .refine((couriers) => new Set(couriers).size === couriers.length, {
        error: "List each courier once",
      }),
    defaultValue: [] as CourierProvider[],
  }),
  "online.courierHomeDistrict": define({
    label: "Branch district (courier rates)",
    description:
      "ONL-18 (D-171): parcels to this district are charged the inside-district fee and given the local delivery deadline; others the outside fee and deadline.",
    group: "online",
    branchOverride: true,
    schema: z.enum(BD_DISTRICTS as [string, ...string[]]).nullable(),
    defaultValue: null as string | null,
  }),
  "online.courierFeeInsidePaisa": define({
    label: "Courier delivery fee inside the district",
    description:
      "ONL-18 (D-171): charged to the customer for a courier parcel within the branch's district.",
    group: "online",
    branchOverride: true,
    schema: z.int().min(0).max(10_000_000),
    defaultValue: 7_000,
  }),
  "online.courierFeeOutsidePaisa": define({
    label: "Courier delivery fee to other districts",
    description:
      "ONL-18 (D-171): charged to the customer for a courier parcel to another district.",
    group: "online",
    branchOverride: true,
    schema: z.int().min(0).max(10_000_000),
    defaultValue: 13_000,
  }),
  "online.deliveryProof": define({
    label: "Proof of delivery",
    description:
      "ONL-15 (D-172): what our rider needs to mark an order delivered — the code the customer got by SMS, a photo of the handover, or either.",
    group: "online",
    branchOverride: true,
    schema: z.enum(DELIVERY_PROOF_MODES),
    defaultValue: "otp_or_photo",
  }),
  "online.riderLocationSharing": define({
    label: "Show the rider's location to the customer",
    description:
      "ONL-15 (D-172): while an order is out, the customer's tracking page shows where the rider is. Positions are kept only while riders have orders out.",
    group: "online",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "online.riderLocationStaleMinutes": define({
    label: "Hide a rider position older than (minutes)",
    description: "ONL-15 (D-172): an old position is not shown as the rider's location.",
    group: "online",
    branchOverride: false,
    schema: z.int().min(1).max(120),
    defaultValue: 10,
  }),
  "online.riderLocationRetentionDays": define({
    label: "Keep rider positions for (days)",
    description:
      "ONL-15 (D-172): positions older than this are deleted each night (personal data, kept no longer than needed).",
    group: "online",
    branchOverride: false,
    schema: z.int().min(1).max(365),
    defaultValue: 30,
  }),
  "online.scheduleMaxActive": define({
    label: "Scheduled orders per customer",
    description:
      "ONL-17 (D-172): the most active or paused scheduled orders one customer may keep.",
    group: "online",
    branchOverride: false,
    schema: z.int().min(1).max(50),
    defaultValue: 10,
  }),
  "online.recommendationDays": define({
    label: "Learn recommendations from the last (days)",
    description:
      'ONL-16 (D-172): products bought together in sales of this many days feed "frequently bought together" and "picked for you".',
    group: "online",
    branchOverride: false,
    schema: z.int().min(7).max(730),
    defaultValue: 90,
  }),
  "online.advanceRefundDays": define({
    label: "Refund an advance within (days)",
    description:
      "Digital Commerce Guidelines: an advance paid for an order not delivered is refunded within this many days (ONL-33; applies once online payment is on, ONL-14).",
    group: "online",
    branchOverride: false,
    schema: z.int().min(1).max(30),
    defaultValue: 10,
  }),
  "online.advanceCapNotReadyBp": define({
    label: "Largest advance for goods not in stock",
    description:
      "Digital Commerce Guidelines: for goods not ready to deliver, at most this share of the price may be taken in advance (ONL-33).",
    group: "online",
    branchOverride: false,
    schema: z.int().min(0).max(10_000),
    defaultValue: 1_000,
  }),
  "online.riderCashLimitPaisa": define({
    label: "Cash a rider may hold",
    description:
      "Orders are not sent out with a rider whose cash in hand (collected, not yet handed in, plus orders out with them) would pass this. 0 = no limit (ONL-32).",
    group: "online",
    branchOverride: true,
    schema: z.int().min(0).max(100_000_000_00),
    defaultValue: 2_000_000,
  }),
  "online.darkStore": define({
    label: "Dark store",
    description:
      "ONL-27 (D-209): the branch serves online orders from its shelves: the dark-store board times each stage of an order against the SLA below and alerts managers when one runs late.",
    group: "online",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "online.darkStoreSla": define({
    label: "Dark store: minutes per stage",
    description:
      "ONL-27 (D-209): how long an order may wait to be picked, take to pick, and wait for a rider. A slot order's clock starts the lead time before its expected time.",
    group: "online",
    branchOverride: true,
    schema: darkStoreSlaSchema,
    defaultValue: DEFAULT_DARK_STORE_SLA,
  }),
  "online.slottingVelocityDays": define({
    label: "Slotting: days of online sales to rank products by",
    description:
      "ONL-27 (D-209): fast movers are suggested for the bins nearest the start of the walk.",
    group: "online",
    branchOverride: true,
    schema: z.int().min(7).max(180),
    defaultValue: 28,
  }),
  "online.tripMaxStops": define({
    label: "Most orders on one rider trip",
    description: "ONL-28 (D-209): a trip carries at most this many orders.",
    group: "online",
    branchOverride: true,
    schema: z.int().min(1).max(RIDER_TRIP_MAX_STOPS),
    defaultValue: 8,
  }),
  "online.maskCustomerPhone": define({
    label: "Hide customers' numbers from riders and pickers",
    description:
      "ONL-29 (D-210): riders and pickers see the customer's number masked and call through the shop's virtual number; the customer calls the same number back to reach the rider.",
    group: "online",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "online.maskedCallNumber": define({
    label: "Virtual number for masked calls",
    description:
      "ONL-29 (D-210): the number both phones show (from the voice provider). Empty: masked calls are not offered and riders call the branch.",
    group: "online",
    branchOverride: true,
    schema: bdPhoneSchema.nullable(),
    defaultValue: null,
  }),
  "online.maskedCallGraceMinutes": define({
    label: "Masked calls after delivery (minutes)",
    description:
      "ONL-29 (D-210): the rider and customer can still reach each other this long after delivery (a forgotten bag, change).",
    group: "online",
    branchOverride: true,
    schema: z.int().min(0).max(240),
    defaultValue: 30,
  }),
  "online.maskedCallMaxSeconds": define({
    label: "Longest masked call (seconds)",
    description: "ONL-29 (D-210): the provider ends a bridged call after this long.",
    group: "online",
    branchOverride: true,
    schema: z.int().min(60).max(1_800),
    defaultValue: 600,
  }),
  "online.doorBanglaQr": define({
    label: "Riders take Bangla QR at the door",
    description:
      "ONL-30 (D-210): the rider shows a dynamic Bangla QR for the cash on delivery; needs the branch's Bangla QR merchant account.",
    group: "online",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "online.substitutionReplyMinutes": define({
    label: "Minutes to answer a substitute",
    description:
      "How long a customer has to accept or decline a substitute in the app (APP-11). Unanswered, the order's own choice applies (call, send similar, or leave out).",
    group: "online",
    branchOverride: true,
    schema: z.int().min(2).max(60),
    defaultValue: 10,
  }),
  "online.weighedOverPickBp": define({
    label: "Weighed items: allowed over-weight",
    description:
      "A weighed product (rice, fish, meat) may be picked up to this much over the ordered weight; the customer pays for what is weighed (ONL-22).",
    group: "online",
    branchOverride: true,
    schema: z.int().min(0).max(5_000),
    defaultValue: 1_000,
  }),
  "online.refundPolicy": define({
    label: "Refund policy",
    description: "Published on the storefront and in the app (ONL-34).",
    group: "online",
    branchOverride: false,
    schema: z.string().trim().max(4000),
    defaultValue: "",
  }),
  "online.returnPolicy": define({
    label: "Return policy",
    description: "Published on the storefront and in the app (ONL-34).",
    group: "online",
    branchOverride: false,
    schema: z.string().trim().max(4000),
    defaultValue: "",
  }),
  "online.deliveryTerms": define({
    label: "Delivery terms",
    description: "Delivery areas, times and charges as published on the storefront (ONL-34).",
    group: "online",
    branchOverride: false,
    schema: z.string().trim().max(4000),
    defaultValue: "",
  }),
  "sms.monthlyBudgetPaisa": define({
    label: "Monthly SMS budget",
    description:
      "What SMS may cost in a month (NTF-04). Above it, order updates and other messages are skipped; sign-in codes are always sent. Owners are alerted at 80 % and 100 %.",
    group: "sms",
    branchOverride: false,
    schema: z.int().min(0).max(100_000_000),
    defaultValue: 200_000,
  }),
  "sms.costPerSegmentPaisa": define({
    label: "Cost of one SMS part",
    description: "What the gateway charges per SMS part (160 plain or 70 Unicode characters).",
    group: "sms",
    branchOverride: false,
    schema: z.int().min(0).max(10_000),
    defaultValue: 35,
  }),
  "sms.nonMaskingCostPerSegmentPaisa": define({
    label: "Cost of one promotional SMS part",
    description:
      "What the gateway charges per part on the non-masking (promotional) route (NTF-05).",
    group: "sms",
    branchOverride: false,
    schema: z.int().min(0).max(10_000),
    defaultValue: 25,
  }),
  "sms.promoSendWindow": define({
    label: "Promotional send window",
    description:
      "Campaign and automation messages go out only between these times (Asia/Dhaka), on every channel; outside it they wait (NTF-06). At most one goes to a customer a day.",
    group: "sms",
    branchOverride: false,
    schema: sendWindowSchema,
    defaultValue: DEFAULT_PROMO_SEND_WINDOW,
  }),
  "sms.whatsappFirst": define({
    label: "WhatsApp first for receipts and order updates",
    description:
      "Receipt links and order updates go as a WhatsApp utility message first and by SMS when the customer has no WhatsApp, or WhatsApp is not set up for that message (NTF-07).",
    group: "sms",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "sms.ownerDailySummary": define({
    label: "Send the owner a daily summary by SMS",
    description: "Each evening the owner gets the day's sales, bills, cash in hand and receivable.",
    group: "sms",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "sms.whatsappCostPaisa": define({
    label: "Cost of one WhatsApp message",
    description:
      "Recorded against each WhatsApp message in the message log (what Meta charges per utility or marketing message).",
    group: "sms",
    branchOverride: false,
    schema: z.int().min(0).max(10_000),
    defaultValue: 0,
  }),
  "loyalty.consentRequired": define({
    label: "Points only with loyalty consent",
    description:
      "A customer earns points only after saying yes to the loyalty programme (CUS-07). Turning it off lets every customer earn.",
    group: "loyalty",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "sms.guardianAge": define({
    label: "Guardian consent below age",
    description:
      "Customers younger than this need a parent or guardian to say yes to marketing, profiling or loyalty (CUS-13). Never below 18.",
    group: "sms",
    branchOverride: false,
    schema: z.int().min(18).max(21),
    defaultValue: 18,
  }),
  "sms.privacyNoticeVersion": define({
    label: "Current privacy notice version",
    description:
      "Stored with every consent the customer gives or withdraws, so you can show which notice they saw (CUS-07).",
    group: "sms",
    branchOverride: false,
    schema: z.string().trim().min(1).max(40),
    defaultValue: "1",
  }),
  "credit.limitReviewMonths": define({
    label: "Credit limit review period (months)",
    description:
      "How many months of buying and paying the limit review suggestions look at (CRD-21).",
    group: "credit",
    branchOverride: false,
    schema: z.int().min(3).max(24),
    defaultValue: 6,
  }),
  "credit.remoteRepayment": define({
    label: "Customers can pay dues online",
    description:
      "From the statement link and the app, credit customers pay by bKash, Nagad, card or Bangla QR, or send a bank transfer claim (CRD-19).",
    group: "credit",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "credit.repaymentMinPaisa": define({
    label: "Least online repayment",
    description:
      "The smallest amount a customer can pay online at once; the whole balance when it is less (CRD-19).",
    group: "credit",
    branchOverride: false,
    schema: z.int().min(1).max(MAX_REPAYMENT_MIN_PAISA),
    defaultValue: 10_000,
  }),
  "credit.autoDebit": define({
    label: "Customers can set up bKash auto-debit",
    description:
      "Credit customers can let the shop charge their dues each month through a bKash agreement, up to the cap they choose (CRD-20).",
    group: "credit",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "credit.autoDebitRetries": define({
    label: "Auto-debit tries after a failure",
    description:
      "How many more days a failed monthly auto-debit charge is tried again (CRD-20). 0: once a month only.",
    group: "credit",
    branchOverride: false,
    schema: z.int().min(0).max(MAX_AUTO_DEBIT_RETRIES),
    defaultValue: 3,
  }),
  "credit.repaymentBankAccount": define({
    label: "Bank account for dues transfers",
    description:
      "Shown to credit customers who pay by bank transfer; they send the transfer reference for staff to verify. Empty: bank transfers are not offered (CRD-19).",
    group: "credit",
    branchOverride: false,
    schema: repaymentBankAccountSchema.nullable(),
    defaultValue: null as RepaymentBankAccount | null,
  }),
  "credit.monthInvoiceAccountTypes": define({
    label: "Monthly consolidated invoice for",
    description:
      "Credit account types that get one consolidated invoice for each month's credit sales on the 1st (CRD-23).",
    group: "credit",
    branchOverride: false,
    schema: z.array(z.enum(CREDIT_ACCOUNT_TYPES)).max(CREDIT_ACCOUNT_TYPES.length),
    defaultValue: ["institutional"],
  }),
  "credit.autoHold": define({
    label: "Put accounts on hold automatically",
    description:
      "Credit accounts overdue beyond their grace days or above their limit go on hold, and come off hold by themselves when cleared (CRD-18).",
    group: "credit",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "credit.activitySms": define({
    label: "SMS after credit sales and payments",
    description:
      "Credit customers get an SMS with the amount and their new balance after every credit sale and every payment (CRD-16).",
    group: "credit",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "credit.monthlyStatementSms": define({
    label: "Monthly statement by SMS",
    description:
      "On the 1st, every credit customer with a balance or activity last month gets the month's figures and a link to the full statement (CRD-17).",
    group: "credit",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "credit.dueReminders": define({
    label: "Due reminders by SMS",
    description:
      "CRD-08 (D-228): credit customers get an SMS with the amount due, the due date and their balance — the set number of days before the earliest open invoice falls due, on the first day it is overdue, and again every so many days while it stays overdue (0: once). Staff can also send one at any time.",
    group: "credit",
    branchOverride: false,
    schema: z.strictObject({
      enabled: z.boolean(),
      daysBefore: z.int().min(0).max(30),
      overdueEveryDays: z.int().min(0).max(30),
    }),
    defaultValue: { enabled: true, daysBefore: 2, overdueEveryDays: 7 },
  }),
  "credit.statementLinkDays": define({
    label: "Statement link valid for (days)",
    description: "How long the statement link in the monthly SMS works.",
    group: "credit",
    branchOverride: false,
    schema: z.int().min(1).max(90),
    defaultValue: 30,
  }),
  "credit.provisionRatesBp": define({
    label: "Doubtful-debt provision rates",
    description:
      "Share of what is owed that is provided for, by the age of the bill (CRD-22): 0–7, 8–15, 16–30, 31–60 and over 60 days.",
    group: "credit",
    branchOverride: false,
    schema: z.strictObject({
      d0to7: z.int().min(0).max(10_000),
      d8to15: z.int().min(0).max(10_000),
      d16to30: z.int().min(0).max(10_000),
      d31to60: z.int().min(0).max(10_000),
      over60: z.int().min(0).max(10_000),
    }),
    defaultValue: { d0to7: 0, d8to15: 0, d16to30: 500, d31to60: 2500, over60: 5000 },
  }),
  "credit.offlineCapPaisa": define({
    label: "Offline credit cap per customer",
    description: "Most credit a desktop POS may give one customer while offline.",
    group: "credit",
    branchOverride: false,
    schema: z.int().min(0).max(100_000_000),
    defaultValue: 200_000,
  }),
  "pos.desktopMinAppVersion": define({
    label: "Desktop POS minimum version",
    description:
      "Desktop counters older than this (major.minor.patch) stop selling until they update (DSK-07). Empty: any version.",
    group: "pos",
    branchOverride: false,
    schema: z.union([z.literal(""), z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,6}$/)]),
    defaultValue: "",
  }),
  "pos.desktopIdleLockMinutes": define({
    label: "Desktop POS locks after (minutes idle)",
    description:
      "The desktop counter locks itself after this many idle minutes; the PIN opens it (06 §11).",
    group: "pos",
    branchOverride: true,
    schema: z.int().min(1).max(5),
    defaultValue: 5,
  }),
  "pos.scaleBarcodePrefix": define({
    label: "Scale label prefix",
    description:
      "EAN-13 codes starting with these one or two digits are read as scale labels (scale code, then weight or price).",
    group: "pos",
    branchOverride: true,
    schema: z.string().regex(/^\d{1,2}$/),
    defaultValue: "2",
  }),
  "pos.scaleBarcodeValue": define({
    label: "Scale labels carry",
    description: "Whether scale labels embed the weight in grams or the price in paisa.",
    group: "pos",
    branchOverride: true,
    schema: z.enum(["weight", "price"]),
    defaultValue: "weight" as "weight" | "price",
  }),
  "pos.labelScaleStaleMinutes": define({
    label: "Scale price alert after",
    description:
      "Minutes a label-printing scale may print an out-of-date PLU list before managers are told (INT-12).",
    group: "pos",
    branchOverride: true,
    schema: z.int().min(5).max(1440),
    defaultValue: 30,
  }),
  "pos.labelScaleRequireVerification": define({
    label: "Scales need legal verification",
    description:
      "Label-printing scales get PLUs only when linked to a weighing scale with an unexpired verification (CMP-03).",
    group: "pos",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "purchasing.costChangeWarnBp": define({
    label: "Cost change warning",
    description:
      "A goods receipt warns when a unit cost moves more than this share from the average (basis points).",
    group: "purchasing",
    branchOverride: false,
    schema: z.int().min(0).max(10_000),
    defaultValue: 1000,
  }),
  "purchasing.inputVatRecoverable": define({
    label: "Input VAT is reclaimed",
    description:
      "When on, VAT on supplier bills is kept out of stock cost because it is claimed back as input credit.",
    group: "purchasing",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "loyalty.enabled": define({
    label: "Loyalty points",
    description:
      "When on, identified customers earn points on their purchases and can pay with them (CUS-03).",
    group: "loyalty",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "loyalty.earnUnitPaisa": define({
    label: "Points are earned per",
    description: "Spend (after discounts, excluding the part paid with points) that earns points.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(100).max(10_000_000),
    defaultValue: 10_000,
  }),
  "loyalty.pointsPerUnit": define({
    label: "Points earned per unit of spend",
    description: "How many points each full unit of spend earns.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(1).max(1000),
    defaultValue: 1,
  }),
  "loyalty.redeemValuePaisa": define({
    label: "Value of one point",
    description: "What one point pays when it is redeemed.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(1).max(100_000),
    defaultValue: 100,
  }),
  "loyalty.minRedeemPoints": define({
    label: "Minimum redemption",
    description: "Points are redeemed in multiples of this many points.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(1).max(100_000),
    defaultValue: 10,
  }),
  "loyalty.deferRevenue": define({
    label: "Defer loyalty revenue (IFRS 15)",
    description:
      "FIN-15 (D-205): each day's points are measured as a contract liability — revenue deferred when points are earned, recognised on redemption and as breakage on expiry. Off: points stay an expense when redeemed (not IFRS 15).",
    group: "loyalty",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "loyalty.expectedRedemptionBp": define({
    label: "Expected points redemption (basis points)",
    description:
      "FIN-15 (D-205): the share of points expected to be redeemed, from history (10000 = all). Lower values defer less and recognise expected breakage as points are redeemed. Keep 10000 until the shop has a reliable history.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(1000).max(10_000),
    defaultValue: 10_000,
  }),
  "loyalty.expiryMonths": define({
    label: "Points expire after (months)",
    description:
      "Points not used within this many months of earning expire, oldest first. 0 = never.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(0).max(120),
    defaultValue: 12,
  }),
  "loyalty.tierWindowMonths": define({
    label: "Tier qualifying window",
    description:
      "Months of spend (sales less returns) that count towards a membership tier (MKT-01).",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(1).max(36),
    defaultValue: 12,
  }),
  "loyalty.tierValidityMonths": define({
    label: "Tier kept for",
    description:
      "Months a tier is kept once reached or renewed; a lower tier applies only after this (MKT-01).",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(1).max(36),
    defaultValue: 12,
  }),
  "loyalty.rfmWindowDays": define({
    label: "RFM window",
    description:
      "Days of sales that RFM scores (recency, frequency, spend) are worked out over, for segments (MKT-02).",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(30).max(1095),
    defaultValue: 365,
  }),
  "loyalty.referralEnabled": define({
    label: "Referral programme",
    description:
      "When on, a new customer can name the customer who sent them; both earn points once the new customer's first purchases reach the minimum (MKT-07).",
    group: "loyalty",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "loyalty.referrerPoints": define({
    label: "Points for the referrer",
    description: "Points the referring customer earns for each new customer who qualifies.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(0).max(100_000),
    defaultValue: 100,
  }),
  "loyalty.refereePoints": define({
    label: "Points for the new customer",
    description: "Points the new customer earns when their purchases qualify.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(0).max(100_000),
    defaultValue: 50,
  }),
  "loyalty.referralMinSpendPaisa": define({
    label: "Qualifying spend",
    description:
      "What the new customer must spend (sales less returns) within the qualifying window for the referral to pay out.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(0).max(100_000_000),
    defaultValue: 50_000,
  }),
  "loyalty.referralWindowDays": define({
    label: "Qualifying window",
    description: "Days after the referral is recorded in which the new customer's purchases count.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(1).max(365),
    defaultValue: 30,
  }),
  "loyalty.referralMonthlyCap": define({
    label: "Referrals rewarded a month",
    description: "Most referrals one customer is rewarded for in a calendar month (abuse guard).",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(1).max(1000),
    defaultValue: 10,
  }),
  "sms.campaignPerMinute": define({
    label: "Campaign messages a minute",
    description:
      "How many campaign and automation messages go out each minute, across channels (MKT-03 throttling); a campaign may set a lower rate.",
    group: "sms",
    branchOverride: false,
    schema: z.int().min(1).max(1000),
    defaultValue: 60,
  }),
  "sms.feedbackLinkDays": define({
    label: "Feedback links stay open",
    description:
      "Days a personal feedback link ({feedback} in a message) can be answered (MKT-10).",
    group: "sms",
    branchOverride: false,
    schema: z.int().min(1).max(90),
    defaultValue: 14,
  }),
  "sales.belowDeclaredPrice": define({
    label: "Price below the Mushak-4.3 declared price",
    description:
      "D-159 (Q-VAT13): a selling price that, excluding VAT, is below the price declared on the Mushak-4.3 in force at a branch is refused until a new declaration is filed — or only warned about (the price check lists it).",
    group: "sales",
    branchOverride: false,
    schema: z.enum(["refuse", "warn"]),
    defaultValue: "refuse",
  }),
  "sales.tobaccoMinPackCount": define({
    label: "Smallest tobacco pack",
    description:
      "CAT-21, D-159 (Q-CAT21): tobacco sold by the piece must come in packs of at least this many sticks (no single sticks).",
    group: "sales",
    branchOverride: false,
    schema: z.int().min(2).max(100),
    defaultValue: 10,
  }),
  "sales.electronicRefundMethod": define({
    label: "Refund of MFS, card and bank payments",
    description:
      "D-159 (Q-PR6): how money paid by bKash, Nagad, card or bank goes back on a return — cash from the drawer, store credit, or back by the original method (sent by staff from the merchant account). A manager can choose another way on a return.",
    group: "sales",
    branchOverride: true,
    schema: z.enum(["cash", "store_credit", "original_method_manual"]),
    defaultValue: "cash",
  }),
  "inventory.adjustmentApprovalThresholdPaisa": define({
    label: "Adjustment approval threshold",
    description:
      "Stock adjustments worth more than this (at average cost) wait for approval by a second person.",
    group: "inventory",
    branchOverride: true,
    schema: z.int().min(0).max(10_000_000_000),
    defaultValue: 500_000,
  }),
  "inventory.shelfCameraPilotBranchId": define({
    label: "Shelf camera pilot store",
    description:
      "INT-17 (D-218): the one branch where shelf cameras run. Cameras of other branches are refused. Empty: no pilot.",
    group: "inventory",
    branchOverride: false,
    schema: z.uuidv7().nullable(),
    defaultValue: null as string | null,
  }),
  "inventory.shelfCameraSilentHours": define({
    label: "Shelf camera silent after",
    description:
      "Managers are told when a shelf camera sends no picture for this many hours (INT-17).",
    group: "inventory",
    branchOverride: true,
    schema: z.int().min(1).max(72),
    defaultValue: 4,
  }),
  "inventory.shelfCameraMinConfidenceBp": define({
    label: "Shelf camera minimum confidence",
    description:
      "Slots the camera reads with less confidence (basis points) are not judged, so a blurred picture raises no false finding (INT-17).",
    group: "inventory",
    branchOverride: true,
    schema: z.int().min(0).max(10_000),
    defaultValue: 7000,
  }),
  "inventory.expiryPullDaysAhead": define({
    label: "Expiry pull days ahead",
    description:
      "WFL-05: each morning every branch gets a task to pull from the shelf the batches that expire within this many days (0 = today and already expired).",
    group: "inventory",
    branchOverride: true,
    schema: z.int().min(0).max(30),
    defaultValue: 1,
  }),
  "inventory.interCompanyMarkupBp": define({
    label: "Inter-company sale markup",
    description:
      "D-159 (Q-ORG13): goods sent to a branch of another legal entity are sold to it. A line without a price is sold at the sender's average cost plus this markup (excluding VAT).",
    group: "inventory",
    branchOverride: true,
    schema: z.int().min(0).max(10_000),
    defaultValue: 0,
  }),
  "inventory.nearExpiryDays": define({
    label: "Near-expiry warning (days)",
    description:
      "Batches expiring within this many days raise a near-expiry alert and a markdown suggestion.",
    group: "inventory",
    branchOverride: true,
    schema: z.int().min(1).max(365),
    defaultValue: 30,
  }),
  "purchasing.reorderCoverDays": define({
    label: "Reorder cover (days)",
    description:
      "Reorder suggestions buy enough for the supplier's lead time plus this many days of sales.",
    group: "purchasing",
    branchOverride: true,
    schema: z.int().min(1).max(180),
    defaultValue: 7,
  }),
  "purchasing.otbControl": define({
    label: "Open-to-buy control",
    description:
      "Approving a purchase order past an open-to-buy budget: block (only someone allowed to override, who confirms it), warn (confirm to approve) or off (PUR-15).",
    group: "purchasing",
    branchOverride: false,
    schema: z.enum(["block", "warn", "off"]),
    defaultValue: "block",
  }),
  "purchasing.safetyStockDays": define({
    label: "Safety stock (days of sales)",
    description:
      "Order proposals keep this many extra days of sales against late deliveries and busy days (PUR-14).",
    group: "purchasing",
    branchOverride: true,
    schema: z.int().min(0).max(60),
    defaultValue: 2,
  }),
  "purchasing.shelfLifeSellWithinBp": define({
    label: "Sell within (share of shelf life)",
    description:
      "An order is cut so that stock sells within this share of the product's shelf life, in basis points (7000 = 70 %).",
    group: "purchasing",
    branchOverride: true,
    schema: z.int().min(1000).max(10_000),
    defaultValue: 7000,
  }),
  "purchasing.wasteFeedback": define({
    label: "Order less after waste and markdowns",
    description:
      "Order proposals lower the cover of items written off or marked down in the sales-history window.",
    group: "purchasing",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "purchasing.markdownFeedbackBp": define({
    label: "Cut per markdown (basis points)",
    description: "Each near-expiry markdown in the window lowers the order by this much.",
    group: "purchasing",
    branchOverride: true,
    schema: z.int().min(0).max(5000),
    defaultValue: 1000,
  }),
  "purchasing.maxFeedbackBp": define({
    label: "Largest waste and markdown cut (basis points)",
    description: "Waste and markdowns never lower an order by more than this.",
    group: "purchasing",
    branchOverride: true,
    schema: z.int().min(0).max(9000),
    defaultValue: 5000,
  }),
  "purchasing.highWasteBp": define({
    label: "High waste (basis points of sales)",
    description: "A line whose waste is at least this share of what sold needs the buyer's review.",
    group: "purchasing",
    branchOverride: true,
    schema: z.int().min(0).max(10_000),
    defaultValue: 1000,
  }),
  "purchasing.largeOrderPaisa": define({
    label: "Large order line (paisa)",
    description: "A proposal line worth at least this needs the buyer's review.",
    group: "purchasing",
    branchOverride: true,
    schema: z.int().min(0).max(Number.MAX_SAFE_INTEGER),
    defaultValue: 5_000_000,
  }),
  "purchasing.forecastGapBp": define({
    label: "Forecast gap (basis points)",
    description:
      "A line whose forecast and sales average differ by at least this share needs the buyer's review.",
    group: "purchasing",
    branchOverride: true,
    schema: z.int().min(0).max(100_000),
    defaultValue: 5000,
  }),
  "inventory.replenishFromWarehouseId": define({
    label: "Replenished from warehouse",
    description:
      "The warehouse (DC) that refills this branch; automatic replenishment requests go to it. Empty: none.",
    group: "inventory",
    branchOverride: true,
    schema: z.union([z.literal(""), z.uuidv7()]),
    defaultValue: "" as string,
  }),
  "inventory.abcWindowDays": define({
    label: "ABC classes: days of sales",
    description:
      "Products are ranked by sales value over this many days: the top 80 % of value is class A, the next 15 % B, the rest C (WMS-10).",
    group: "inventory",
    branchOverride: true,
    schema: z.int().min(7).max(365),
    defaultValue: 90,
  }),
  "inventory.replenishLeadDays": define({
    label: "Warehouse delivery time (days)",
    description: "Days from a replenishment request to the goods arriving from the warehouse.",
    group: "inventory",
    branchOverride: true,
    schema: z.int().min(0).max(30),
    defaultValue: 1,
  }),
  "inventory.replenishCoverDays": define({
    label: "Replenishment cover (days)",
    description:
      "Replenishment requests ask for enough for the delivery time plus this many days of sales, or up to the maximum.",
    group: "inventory",
    branchOverride: true,
    schema: z.int().min(1).max(60),
    defaultValue: 3,
  }),
  "hr.lateGraceMinutes": define({
    label: "Late after (minutes)",
    description: "A clock-in this many minutes after the rostered start counts as late (HRM-04).",
    group: "hr",
    branchOverride: true,
    schema: z.int().min(0).max(120),
    defaultValue: 10,
  }),
  "hr.leaveSkipsDayOff": define({
    label: "Leave skips rostered days off",
    description:
      "D-159 (Q-HR1): a day the roster marks as the employee's weekly day off, inside a leave request, is not charged as a leave day (holidays never are).",
    group: "hr",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "hr.absenceDeductionMethod": define({
    label: "Absence and unpaid leave deduction",
    description:
      "D-159 (Q-HR2): what a day of absence or unpaid leave costs — basic ÷ days in the month, basic ÷ 30, or gross ÷ 30.",
    group: "hr",
    branchOverride: true,
    schema: z.enum(["basic_days_in_month", "basic_30", "gross_30"]),
    defaultValue: "basic_days_in_month",
  }),
  "hr.clockInGeofence": define({
    label: "Phone clock-in area",
    description:
      "Where staff may clock in from a phone: the branch's position and a radius in metres. Without it, phone clock-ins wait for approval (HRM-04).",
    group: "hr",
    branchOverride: true,
    schema: z
      .strictObject({
        lat: z.number().min(20).max(27),
        lng: z.number().min(88).max(93),
        radiusMeters: z.int().min(20).max(2000),
      })
      .nullable(),
    defaultValue: null,
  }),
  "purchasing.withholdingEnabled": define({
    label: "Withhold VAT and tax at source (VDS/TDS)",
    description:
      "Switch on when the business is a withholding entity: supplier payments then apply the withholding rules (FIN-08).",
    group: "purchasing",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "purchasing.psrMissing": define({
    label: "Supplier without a valid PSR",
    description:
      "D-159 (Q-FIN18): when a payment with a TDS rule goes to a supplier whose proof of return submission (PSR) does not cover the payment date — withhold at the rule's higher rate, or refuse the payment until the PSR is recorded.",
    group: "purchasing",
    branchOverride: true,
    schema: z.enum(["higher_rate", "block"]),
    defaultValue: "higher_rate",
  }),
  "purchasing.documentExpiryNoticeDays": define({
    label: "Supplier document expiry notice (days)",
    description:
      "Purchasing is reminded this many days before a supplier's licence, certificate or agreement expires, and again when it has (SRM-10).",
    group: "purchasing",
    branchOverride: false,
    schema: z.int().min(1).max(180),
    defaultValue: 30,
  }),
  "purchasing.labelCheckRequired": define({
    label: "Label check on every receipt line",
    description:
      "PUR-12: a goods receipt is posted only when every line's label (MRP, dates, BSTI/BFSA) was checked.",
    group: "purchasing",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "purchasing.labelNonCompliance": define({
    label: "Goods with a non-compliant label",
    description:
      "PUR-12: quarantine them when the receipt is posted, or refuse to post until the line is fixed or removed.",
    group: "purchasing",
    branchOverride: true,
    schema: z.enum(["quarantine", "block"]),
    defaultValue: "quarantine",
  }),
  "purchasing.dock": define({
    label: "Delivery appointments",
    description:
      "SUP-16: whether suppliers book delivery slots at the branch's receiving dock, with the bays, slot length, hours, closed days and how far ahead.",
    group: "purchasing",
    branchOverride: true,
    schema: dockConfigSchema,
    defaultValue: {
      enabled: false,
      docks: 1,
      slotMinutes: 60,
      opensAt: "09:00",
      closesAt: "17:00",
      closedWeekdays: [5],
      bookAheadDays: 14,
    },
  }),
  "inventory.coldMonitoring": define({
    label: "Cold chain alerts",
    description:
      "CLD-02: how far out of range makes a deviation critical, when an unacknowledged one is escalated, and the grace before a temperature log counts as missed.",
    group: "inventory",
    branchOverride: true,
    schema: coldMonitoringConfigSchema,
    defaultValue: { criticalMarginDeci: 30, escalateAfterMinutes: 30, missedLogGraceMinutes: 30 },
  }),
  "inventory.forecasting": define({
    label: "Demand forecast",
    description:
      "BIZ-03: weeks of sales history the forecast learns from, days ahead it forecasts, the lift assumed on promotion days when a product has too few past promotion days to learn its own, and whether reorder and replenishment suggestions use the forecast instead of the plain sales average.",
    group: "inventory",
    branchOverride: true,
    schema: forecastingConfigSchema,
    defaultValue: {
      lookbackWeeks: 8,
      horizonDays: 28,
      promotionUpliftBp: 3000,
      feedReorder: true,
      hijriAdjustDays: 0,
      spikeFactor: 3,
    },
  }),
  "inventory.assortmentRules": define({
    label: "ABC / XYZ classes",
    description:
      "BIZ-04: weeks of sales the classes look at; A = products making up the first share of sales value, B up to the second; X = weekly demand varies by less than the first share of its average, Y up to the second, Z beyond.",
    group: "inventory",
    branchOverride: true,
    schema: assortmentRulesSchema,
    defaultValue: { windowWeeks: 13, aShareBp: 8000, bShareBp: 9500, xCvBp: 5000, yCvBp: 10000 },
  }),
  "sales.analyticsRefreshDays": define({
    label: "Days the reporting store rebuilds each night",
    description:
      "BIZ-01: each night the analytics store is rebuilt for this many days up to yesterday, so late uploads, returns and back-dated corrections reach the dashboards. Rebuild older dates from the analytics workspace.",
    group: "sales",
    branchOverride: false,
    schema: z.int().min(1).max(31),
    defaultValue: 3,
  }),
  "inventory.productionPlanning": define({
    label: "Production planning",
    description:
      "PRD-02: how many weeks of same-weekday sales the production forecast averages, and the safety margin added before whole batches are suggested.",
    group: "inventory",
    branchOverride: true,
    schema: productionPlanningConfigSchema,
    defaultValue: { lookbackWeeks: 4, safetyBp: 1000 },
  }),
  "online.coldDispatchCheck": define({
    label: "Cool-box check at dispatch",
    description:
      "CLD-03: whether a delivery order with chilled or frozen goods needs a passed cool-box temperature check before it goes out, how recent, and the safe ranges.",
    group: "online",
    branchOverride: true,
    schema: dispatchCheckConfigSchema,
    defaultValue: {
      required: true,
      maxAgeMinutes: 60,
      chilledMinDeci: -20,
      chilledMaxDeci: 80,
      frozenMaxDeci: -150,
    },
  }),
  "purchasing.matchTolerance": define({
    label: "Bill matching tolerance",
    description:
      "SUP-08: how far a receipt cost may exceed the order cost (basis points) and an invoice total may differ from the receipt (paisa) and still match.",
    group: "purchasing",
    branchOverride: false,
    schema: matchToleranceSchema,
    defaultValue: { costBp: 0, amountPaisa: 100 },
  }),
  "purchasing.minDaysToExpiry": define({
    label: "Shortest shelf life accepted (days)",
    description: "PUR-12: goods expiring sooner than this after receipt are short-dated.",
    group: "purchasing",
    branchOverride: true,
    schema: z.int().min(0).max(3650),
    defaultValue: 30,
  }),
  "purchasing.farmGradeFactorsBp": define({
    label: "Farm produce grade prices",
    description:
      "PUR-13: what each grade pays, as a share of the day's benchmark price (10,000 = the full benchmark).",
    group: "purchasing",
    branchOverride: true,
    schema: farmGradeFactorsSchema,
    defaultValue: { A: 10_000, B: 9_000, C: 7_500 },
  }),
  "sales.ticketSlaHours": define({
    label: "Customer service response times (hours)",
    description:
      "SVC-02: hours to the first reply and to resolution of a ticket, per priority. The resolution clock stops while waiting for the customer.",
    group: "sales",
    branchOverride: true,
    schema: ticketSlaSchema,
    defaultValue: DEFAULT_TICKET_SLA,
  }),
  "sales.onlineComplaintResponseHours": define({
    label: "Online complaint reply deadline (hours)",
    description:
      "SVC-06 (D-219): an online complaint (storefront, app, WhatsApp, e-mail, SMS, or about an online order) must have a reply within this many hours. The law allows at most 72; a shorter time is stricter.",
    group: "sales",
    branchOverride: false,
    schema: z.int().min(1).max(STATUTORY_RESPONSE_MAX_HOURS),
    defaultValue: STATUTORY_RESPONSE_MAX_HOURS,
  }),
  "sales.onlineComplaintWarnHours": define({
    label: "Online complaint warning (hours before)",
    description:
      "SVC-06: customer service and the branch manager are warned this many hours before an online complaint's reply deadline.",
    group: "sales",
    branchOverride: false,
    schema: z.int().min(1).max(STATUTORY_RESPONSE_MAX_HOURS),
    defaultValue: 24,
  }),
  "sales.recallAuthorityNoticeHours": define({
    label: "Recall: tell the authority within (hours)",
    description:
      "SVC-08 (D-219): the regulator (BFSA, BSTI, DGDA …) must be told about a recall within this many hours of opening it; managers are alerted when it is late.",
    group: "sales",
    branchOverride: false,
    schema: z.int().min(1).max(STATUTORY_RESPONSE_MAX_HOURS),
    defaultValue: 24,
  }),
  "sales.recallCloseNeedsNotices": define({
    label: "Recall needs authority and public notices to close",
    description:
      "SVC-08: a recall cannot be closed until both the authority notice and the public notice are recorded.",
    group: "sales",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "sales.ticketGoodwillLimitPaisa": define({
    label: "Goodwill wallet credit without approval",
    description:
      "SVC-03: the most customer service may put in a customer's wallet per ticket; more needs the wallet adjust permission.",
    group: "sales",
    branchOverride: false,
    schema: z.int().min(0).max(10_000_000),
    defaultValue: 50_000,
  }),
  "purchasing.supplierScoreWeights": define({
    label: "Supplier scorecard weights",
    description:
      "SRM-06: how much on-time delivery, fill rate, quality (returns), price stability and claims count in a supplier's overall score; they add up to 100 %.",
    group: "purchasing",
    branchOverride: false,
    schema: supplierScoreWeightsSchema,
    defaultValue: {
      onTimeBp: 3000,
      fillRateBp: 3000,
      qualityBp: 2000,
      priceBp: 1000,
      claimsBp: 1000,
    },
  }),
  "purchasing.reorderVelocityDays": define({
    label: "Sales history for reorders (days)",
    description: "How many past days of sales give the daily rate used by reorder suggestions.",
    group: "purchasing",
    branchOverride: true,
    schema: z.int().min(7).max(365),
    defaultValue: 30,
  }),
  "pos.changeCreditEnabled": define({
    label: "Keep small change for the customer",
    description:
      "Change the counter cannot give back may be credited to the customer's wallet or as points (POS-27).",
    group: "pos",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "pos.changeCreditMaxPaisa": define({
    label: "Most change kept per bill",
    description:
      "The most change one bill may credit to the wallet or as points; more is handed back in cash (POS-27).",
    group: "pos",
    branchOverride: true,
    schema: z.int().min(1).max(100_000),
    defaultValue: 2000,
  }),
  "pos.signalVoidsPerDay": define({
    label: "Alert: voids per cashier per day",
    description: "More voided bills than this by one cashier in a day raises a signal to managers.",
    group: "pos",
    branchOverride: true,
    schema: z.int().min(1).max(1000),
    defaultValue: 3,
  }),
  "pos.signalLineRemovesPerDay": define({
    label: "Alert: removed lines per cashier per day",
    description: "More lines removed from bills than this by one cashier in a day raises a signal.",
    group: "pos",
    branchOverride: true,
    schema: z.int().min(1).max(1000),
    defaultValue: 10,
  }),
  "pos.signalDrawerOpensPerDay": define({
    label: "Alert: no-sale drawer opens per cashier per day",
    description: "More no-sale drawer opens than this by one cashier in a day raises a signal.",
    group: "pos",
    branchOverride: true,
    schema: z.int().min(1).max(1000),
    defaultValue: 5,
  }),
  "pos.signalDiscountApprovalsPerDay": define({
    label: "Alert: discount approvals per cashier per day",
    description:
      "More approved discounts or price overrides than this for one cashier in a day raises a signal.",
    group: "pos",
    branchOverride: true,
    schema: z.int().min(1).max(1000),
    defaultValue: 5,
  }),
  "receipt.headerText": define({
    label: "Receipt header",
    description: "Printed under the shop name and address, e.g. a slogan or opening hours.",
    group: "receipt",
    branchOverride: true,
    schema: z.string().trim().max(300),
    defaultValue: "",
  }),
  "receipt.footerText": define({
    label: "Receipt footer",
    description: "Printed at the end of every receipt, e.g. the return policy.",
    group: "receipt",
    branchOverride: true,
    schema: z.string().trim().max(500),
    defaultValue: "Thank you for shopping with us.",
  }),
  "receipt.paperWidthMm": define({
    label: "Receipt paper width",
    description: "Width of the thermal roll at this branch's printers (POS-08).",
    group: "receipt",
    branchOverride: true,
    schema: z.union([z.literal(58), z.literal(80)]),
    defaultValue: 80,
  }),
  "receipt.showSavings": define({
    label: "Show savings on the receipt",
    description: 'Prints "You saved ৳…" from promotions and discounts.',
    group: "receipt",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "receipt.showPoints": define({
    label: "Show loyalty points on the receipt",
    description: "Prints the points earned, redeemed and the balance for an identified customer.",
    group: "receipt",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "receipt.showCashier": define({
    label: "Show the cashier's name",
    description: "Prints who served the customer.",
    group: "receipt",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "receipt.showBarcode": define({
    label: "Print the invoice barcode",
    description: "A barcode of the invoice number, scanned to find the sale for a return (POS-09).",
    group: "receipt",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "receipt.eReceiptChannels": define({
    label: "E-receipt channels",
    description:
      "How the receipt link is sent when the counter does not choose: tried in this order until one sends (POS-33).",
    group: "receipt",
    branchOverride: true,
    schema: z
      .array(z.enum(["whatsapp", "email", "sms"]))
      .min(1)
      .max(3),
    defaultValue: ["whatsapp", "email", "sms"],
  }),
  "receipt.captureMinutes": define({
    label: "Customer display receipt QR: minutes open",
    description:
      "How long the QR code on the customer display takes a number or e-mail for the e-receipt (POS-33).",
    group: "receipt",
    branchOverride: true,
    schema: z.int().min(1).max(60),
    defaultValue: 10,
  }),
  "receipt.showReceiptLinkQr": define({
    label: "Print a QR code to the online receipt",
    description: "A QR code the customer scans to keep the receipt on their phone.",
    group: "receipt",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "payments.railLimits": define({
    label: "Bank transfer rail limits",
    description:
      "PAY-08: RTGS from this amount, NPSB up to this amount, BEFTN up to this amount (paisa).",
    group: "payments",
    branchOverride: false,
    schema: railLimitsSchema,
    defaultValue: {
      rtgsMinPaisa: 10_000_000,
      npsbMaxPaisa: 50_000_000,
      beftnMaxPaisa: 5_000_000_000,
    },
  }),
  "payments.enabledMethods": define({
    label: "Payment methods taken",
    description:
      "Methods the counter accepts (ORG-07). A sale or collection with any other method is refused.",
    group: "payments",
    branchOverride: true,
    schema: z
      .array(z.enum(COUNTER_PAYMENT_METHODS))
      .min(1)
      .refine((methods) => new Set(methods).size === methods.length, {
        error: "List each method once",
      })
      .refine((methods) => methods.includes("cash"), { error: "Cash is always taken" }),
    defaultValue: [...COUNTER_PAYMENT_METHODS],
  }),
  "payments.giftCardValidityMonths": define({
    label: "Gift card validity (months)",
    description:
      "How long a gift card's balance can be spent after it is sold or issued (MKT-05); 0 = never expires. Refunds and corrections do not extend it.",
    group: "payments",
    branchOverride: false,
    schema: z.int().min(0).max(120),
    defaultValue: 24,
  }),
  "payments.giftCardMinPaisa": define({
    label: "Smallest gift card load",
    description: "The least a gift card can be sold or issued for (MKT-05).",
    group: "payments",
    branchOverride: false,
    schema: z.int().min(100).max(100_000_000),
    defaultValue: 10_000,
  }),
  "payments.giftCardMaxPaisa": define({
    label: "Largest gift card load",
    description:
      "The most one gift card can be sold or issued for (MKT-05); keeps stored value within anti-money-laundering comfort.",
    group: "payments",
    branchOverride: false,
    schema: z.int().min(100).max(100_000_000),
    defaultValue: 2_500_000,
  }),
  "payments.walletMaxBalancePaisa": define({
    label: "Largest wallet balance",
    description:
      "A customer wallet (store credit) cannot be topped up beyond this (MKT-06); refunds and cashback may still be kept.",
    group: "payments",
    branchOverride: false,
    schema: z.int().min(100).max(1_000_000_000),
    defaultValue: 5_000_000,
  }),
  "payments.qrImages": define({
    label: "Payment QR codes",
    description:
      "The merchant QR image (uploaded as a payment QR file) shown on the customer display when that method is chosen (CFD-04).",
    group: "payments",
    branchOverride: true,
    schema: z
      .array(z.strictObject({ method: z.enum(PAYMENT_ACCOUNT_METHODS), fileId: z.uuidv7() }))
      .max(10)
      .refine((rows) => new Set(rows.map((row) => row.method)).size === rows.length, {
        error: "One QR code per method",
      }),
    defaultValue: [] as { method: PaymentAccountMethod; fileId: string }[],
  }),
  "payments.banglaQrMerchant": define({
    label: "Dynamic Bangla QR merchant account",
    description:
      "POS-25, INT-02 (D-170): the acquirer's merchant account the counter's dynamic Bangla QR codes pay into. Set: a Bangla QR payment at the counter must be a QR made for that bill and found paid. Empty: Bangla QR is taken with the static code and the transaction id.",
    group: "payments",
    branchOverride: true,
    schema: banglaQrMerchantSchema.nullable(),
    defaultValue: null as BanglaQrMerchant | null,
  }),
  "payments.banglaQrSettlementAccountId": define({
    label: "Central Bangla QR settlement account",
    description:
      "PAY-11 (D-203): the bank account (cash account of type bank) the acquirer pays every outlet's Bangla QR takings into. Set: Bangla QR settlements must be posted to it, and a settlement file imported without an account lands there. Empty: each settlement names its account.",
    group: "payments",
    branchOverride: false,
    schema: z.uuidv7().nullable(),
    defaultValue: null as string | null,
  }),
  "payments.qrIntentMinutes": define({
    label: "Bangla QR valid for (minutes)",
    description: "A dynamic QR shown for a bill can be paid for this long (POS-25).",
    group: "payments",
    branchOverride: true,
    schema: z.int().min(1).max(30),
    defaultValue: 5,
  }),
  "payments.onlineGateways": define({
    label: "Online payment gateways",
    description:
      "ONL-14, INT-01 (D-170): the gateways customers may pay online orders with. Empty: online orders are cash on delivery or credit only. A gateway also needs its keys on the server.",
    group: "payments",
    branchOverride: true,
    schema: z
      .array(z.enum(PAYMENT_GATEWAYS))
      .max(PAYMENT_GATEWAYS.length)
      .refine((gateways) => new Set(gateways).size === gateways.length, {
        error: "List each gateway once",
      }),
    defaultValue: [] as PaymentGateway[],
  }),
  "payments.onlinePaymentMinutes": define({
    label: "Time to pay an online order (minutes)",
    description:
      "ONL-14: an order to be paid online that is still unpaid after this long is cancelled, and its reserved stock released.",
    group: "payments",
    branchOverride: true,
    schema: z.int().min(5).max(1440),
    defaultValue: 30,
  }),
  "payments.preAuthorise": define({
    label: "Hold, then take what is picked",
    description:
      "ONL-23 (D-206): with a gateway that can hold money (bKash), an online order's payment is held when the customer pays and only what was picked is taken at packing; the rest is released. Off, or with other gateways: the order is paid in full and any difference refunded.",
    group: "payments",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "payments.preAuthMarginBp": define({
    label: "Hold margin on weighed items (basis points)",
    description:
      "ONL-23 (D-206): weighed items are held for this much more than their estimate, so a heavier pick is still covered (1000 = 10%). Anything over the hold is cash on delivery.",
    group: "payments",
    branchOverride: true,
    schema: z.int().min(0).max(5000),
    defaultValue: 1000,
  }),
  "payments.authorizationHoldHours": define({
    label: "Release held payments after (hours)",
    description:
      "ONL-23 (D-206): a hold not taken by then is released and the order waits for its payment again. Keep it inside the gateway's own hold period.",
    group: "payments",
    branchOverride: false,
    schema: z.int().min(1).max(168),
    defaultValue: 72,
  }),
  "payments.payLinkChannels": define({
    label: "Payment link channels",
    description:
      "PAY-12 (D-204): how an order's pay link reaches the payer, tried in this order until one sends: when a phone or agent order is placed to be paid online, and when staff send it again.",
    group: "payments",
    branchOverride: true,
    schema: payLinkChannelsSchema,
    defaultValue: ["whatsapp", "sms"] as PayLinkChannel[],
  }),
  "payments.gatewaySettlementDays": define({
    label: "Gateway settlement days",
    description:
      "PAY-07: a gateway payment not found in a settlement this many days after it was paid is flagged for follow-up.",
    group: "payments",
    branchOverride: false,
    schema: z.int().min(1).max(30),
    defaultValue: 3,
  }),
  "display.logoFileId": define({
    label: "Customer display logo",
    description:
      "Shown on the customer display while no bill is open (CFD-02). Empty: the business logo.",
    group: "display",
    branchOverride: true,
    schema: z.union([z.literal(""), z.uuidv7()]),
    defaultValue: "" as string,
  }),
  "display.idleImageFileIds": define({
    label: "Customer display pictures",
    description: "Promotional pictures the idle customer display rotates through (CFD-02).",
    group: "display",
    branchOverride: true,
    schema: z
      .array(z.uuidv7())
      .max(12)
      .refine((ids) => new Set(ids).size === ids.length, { error: "List each picture once" }),
    defaultValue: [] as string[],
  }),
  "display.screenSilentMinutes": define({
    label: "In-store screen silent after",
    description:
      "Managers are told when an active in-store screen has not fetched its schedule for this many minutes (ADS-01).",
    group: "display",
    branchOverride: true,
    schema: z.int().min(5).max(1440),
    defaultValue: 30,
  }),
  "online.sponsoredSlotsPerPage": define({
    label: "Sponsored products per page",
    description:
      "The most sponsored products the storefront and app show in one search, category or home page; each is marked Sponsored (ADS-01).",
    group: "online",
    branchOverride: true,
    schema: z.int().min(0).max(10),
    defaultValue: 2,
  }),
  "online.sponsoredViewDedupMinutes": define({
    label: "Count a sponsored view once per visitor within (minutes)",
    description:
      "A sponsored product served again to the same visitor (the signed-in customer, else the network address) within this many minutes is logged but not counted or billed; the proof of play shows these as excluded views (ADS-02, D-227).",
    group: "online",
    branchOverride: false,
    schema: z.int().min(1).max(1440),
    defaultValue: 60,
  }),
  "security.ownerMayApproveOwn": define({
    label: "Owner may approve own documents",
    description:
      "WFL-04 (D-272): the owner may approve a purchase order, adjustment, count, payment batch, payroll or price change they created; each such approval is recorded as a self-approval in the audit log and listed under Approvals → Duty conflicts. Everyone else always needs a second person. Only the owner can change this.",
    group: "security",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
    ownerOnly: true,
  }),
  "security.smallTeamMode": define({
    label: "Small-team mode",
    description:
      "D-273: for a shop run by a few people without a manager. A staff member who holds the approve or override permission may approve their own purchase order, adjustment, count, payment batch, payroll, price change or requisition; each is recorded as a self-approval and listed under Approvals → Duty conflicts. It gives nobody a permission: you still decide who holds manager permissions. Turn it off when the team grows and every approval needs a second person again. Only the owner can change this.",
    group: "security",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
    ownerOnly: true,
  }),
  "security.staffSecondFactorRoles": define({
    label: "Roles that confirm sign-in with an SMS code",
    description:
      "AUTH-03 (D-228): staff with any of these roles get a 6-digit code by SMS to their own mobile after the password, unless the device was remembered. An account of these roles without a mobile number cannot sign in until one is added.",
    group: "security",
    branchOverride: false,
    schema: z
      .array(z.enum(ROLES))
      .max(ROLES.length)
      .refine((roles) => new Set(roles).size === roles.length, { error: "List each role once" }),
    defaultValue: ["owner", "manager", "area_manager", "system_admin"],
  }),
  "security.healthThresholds": define({
    label: "System health warnings",
    description:
      "ADM-05 (D-230): when the system health page warns, and the owner is alerted: a till not seen for this many minutes is offline; a desktop till not synced for this many minutes is behind; no successful backup for this many hours, no restore test for this many days, or no background job run for this many minutes is a problem.",
    group: "security",
    branchOverride: false,
    schema: z.strictObject({
      terminalOfflineMinutes: z.int().min(1).max(1440),
      syncStaleMinutes: z.int().min(5).max(10080),
      backupMaxAgeHours: z.int().min(1).max(168),
      restoreTestMaxAgeDays: z.int().min(1).max(365),
      workerSilentMinutes: z.int().min(2).max(1440),
    }),
    defaultValue: {
      terminalOfflineMinutes: 10,
      syncStaleMinutes: 60,
      backupMaxAgeHours: 26,
      restoreTestMaxAgeDays: 35,
      workerSilentMinutes: 10,
    },
  }),
  "security.dataRetention": define({
    label: "Data retention",
    description:
      "OPS-09 (D-235): how long records that are not financial are kept. Security records: ended sign-in sessions, used one-time codes and sign-in challenges, expired remembered devices and push registrations. Operational logs: background job runs, finished webhook deliveries, closed imports and notifications. Message content: after this, the address and text of sent SMS, e-mail, push and WhatsApp messages are blanked (the count and cost stay). Abandoned carts: online carts and parked till carts not touched for this long. Sales, stock, accounts, VAT records and the audit log are kept for 12 years whatever this says. Archive: a month of the large tables (sales, stock, accounts, audit, messages) moves to the slower archive storage this many months after it ends, when the server has one (OPS-06); it stays readable in every report.",
    group: "security",
    branchOverride: false,
    schema: z.strictObject({
      securityRecordsDays: z.int().min(30).max(3650),
      operationalLogMonths: z.int().min(3).max(120),
      messageContentMonths: z.int().min(6).max(144),
      abandonedCartDays: z.int().min(7).max(365),
      archiveAfterMonths: z.int().min(13).max(240),
    }),
    defaultValue: {
      securityRecordsDays: 90,
      operationalLogMonths: 12,
      messageContentMonths: 24,
      abandonedCartDays: 30,
      archiveAfterMonths: 24,
    },
  }),
  "security.breachAuthorityHours": define({
    label: "Hours to tell the authority about a breach",
    description:
      "CUS-14 (D-243): the deadline, counted from when a breach was found, to tell the data protection authority about a medium or high risk breach. At most 72 hours.",
    group: "security",
    branchOverride: false,
    schema: z.int().min(1).max(72),
    defaultValue: 72,
  }),
  "security.inactiveCustomerErasureYears": define({
    label: "Erase customers inactive for (years)",
    description:
      "CUS-10 (D-243): a customer with no purchase, order or payment for this many years is erased by the nightly retention job, unless a legal hold, a balance or an open order stops it. Their sales stay, without the name and contact details. Empty turns automatic erasure off.",
    group: "security",
    branchOverride: false,
    schema: z.int().min(2).max(20).nullable(),
    defaultValue: 6,
  }),
  "security.privacyRequestDays": define({
    label: "Days to answer a data request",
    description:
      "CUS-09 (D-243): a customer's request for a copy, correction or erasure of their data, or to stop marketing, is due this many days after it is received. At most 30.",
    group: "security",
    branchOverride: false,
    schema: z.int().min(1).max(30),
    defaultValue: 30,
  }),
  "security.legalHoldTwoPersonRelease": define({
    label: "A legal hold is released by someone else",
    description:
      "VAT-21 (D-241): the person who placed a legal hold cannot release it; another person with the legal-hold permission must. Turn off only when one person runs compliance alone.",
    group: "security",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "security.totpRequiredRoles": define({
    label: "Roles that must use an authenticator app",
    description:
      "OPS-10 (D-231): staff with any of these roles confirm sign-in with an authenticator app (TOTP) or a recovery code. Until it is set up, a sign-in can only set it up.",
    group: "security",
    branchOverride: false,
    schema: z
      .array(z.enum(ROLES))
      .max(ROLES.length)
      .refine((roles) => new Set(roles).size === roles.length, { error: "Each role once" }),
    defaultValue: ["owner", "manager", "accountant", "hr", "auditor"],
  }),
  "security.smsSecondFactorFallback": define({
    label: "Allow the SMS code instead of the authenticator",
    description:
      "OPS-10: when the authenticator app is not at hand, staff may ask for the sign-in code by SMS to their own mobile. Off: only the app or a recovery code.",
    group: "security",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "security.backOfficeIpAllowList": define({
    label: "Back-office network allow-list",
    description:
      "06 §12a (D-232): when on, staff may sign in and work only from these addresses or ranges (IPv4/IPv6, CIDR allowed) on the session types listed (default: the browser back office and web POS; desktop tills and the mobile app are tied to their devices). Saving a list that would shut out the network you are saving from is refused.",
    group: "security",
    branchOverride: false,
    schema: z
      .strictObject({
        enabled: z.boolean(),
        ranges: z
          .array(z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()]))
          .max(IP_ALLOWLIST_MAX),
        clients: z.array(z.enum(SESSION_CLIENTS)).min(1).max(SESSION_CLIENTS.length),
      })
      .refine((value) => !value.enabled || value.ranges.length > 0, {
        error: "Add at least one address or range",
        path: ["ranges"],
      }),
    defaultValue: { enabled: false, ranges: [], clients: ["web"] },
  }),
  "security.roleSessionLifetimes": define({
    label: "Shorter sign-in lifetimes for some roles",
    description:
      "06 §12a (D-232): a session of a user with any of these roles ends after this many idle minutes, or this many minutes after sign-in, whichever is sooner; with several, the shortest wins. Staff otherwise get 12 hours idle and 7 days in all. Applies to sessions opened after the change.",
    group: "security",
    branchOverride: false,
    schema: z
      .array(
        z.strictObject({
          role: z.enum(ROLES),
          idleMinutes: z.int().min(SESSION_IDLE_MIN).max(STAFF_IDLE_MAX),
          absoluteMinutes: z.int().min(SESSION_ABSOLUTE_MIN).max(STAFF_ABSOLUTE_MAX),
        }),
      )
      .max(ROLES.length)
      .refine((rows) => new Set(rows.map((row) => row.role)).size === rows.length, {
        error: "Each role once",
      }),
    defaultValue: PRIVILEGED_SESSION_ROLES.map((role) => ({
      role,
      idleMinutes: PRIVILEGED_IDLE_MINUTES,
      absoluteMinutes: PRIVILEGED_ABSOLUTE_MINUTES,
    })),
  }),
  "security.trustedDeviceDays": define({
    label: "Remember a confirmed device for (days)",
    description:
      'AUTH-03: after the SMS code, staff may tick "remember this device" and skip the code there for this many days (0: never remember). A password change or "sign out everywhere" forgets every device.',
    group: "security",
    branchOverride: false,
    schema: z.int().min(0).max(30),
    defaultValue: 30,
  }),
  "assistant.enabled": define({
    label: "Staff AI assistant",
    description:
      "Let staff ask the AI assistant about SOPs, products, tasks and reports (AIA-01, 02). Questions and the records the assistant looks up are sent to Anthropic's Claude API, so it is off until the owner turns it on.",
    group: "assistant",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "assistant.dailyQuestionsPerUser": define({
    label: "Assistant questions per person per day",
    description: "The most questions one staff member may ask the assistant in a business day.",
    group: "assistant",
    branchOverride: false,
    schema: z.int().min(1).max(500),
    defaultValue: 40,
  }),
  "assistant.reportRows": define({
    label: "Report rows the assistant reads",
    description:
      "The most rows of a report answer passed to the assistant and kept with the answer (AIA-02); the asker can open the full answer in the analytics workspace.",
    group: "assistant",
    branchOverride: false,
    schema: z.int().min(10).max(500),
    defaultValue: 100,
  }),
  "display.idleImageSeconds": define({
    label: "Seconds per picture",
    description: "How long each idle picture stays on the customer display.",
    group: "display",
    branchOverride: true,
    schema: z.int().min(3).max(120),
    defaultValue: 8,
  }),
  "sales.priceChangeApproval": define({
    label: "Selling-price changes need a second person",
    description:
      "Every selling-price change (single, bulk, import, price group) waits until someone else with the right to approve prices approves it (AUTH-16, maker-checker).",
    group: "sales",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "sales.vatRateApproval": define({
    label: "VAT-rate changes need a VAT officer and a finance head",
    description:
      "A product's VAT rate or exemption changes only through a request approved by two other people, one as VAT officer and one as finance head (AUTH-16).",
    group: "sales",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "sales.fiscalBacklogAlertMinutes": define({
    label: "Alert when fiscal receipts wait longer than (minutes)",
    description:
      "Branch managers are told when a sale or return has waited this long for its fiscal device to sign it (VAT-18).",
    group: "sales",
    branchOverride: true,
    schema: z.int().min(5).max(1440),
    defaultValue: 60,
  }),
  "display.eslEnabled": define({
    label: "Electronic shelf labels",
    description:
      "Keep a shelf label feed for the branch: every price, promotion or location change becomes a label update for the ESL system (INT-06).",
    group: "display",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "payments.accounts": define({
    label: "Merchant numbers and accounts",
    description:
      "bKash, Nagad and Rocket merchant numbers, bank accounts and card terminals shown at the counter and on receipts.",
    group: "payments",
    branchOverride: true,
    schema: z.array(paymentAccountSchema).max(20),
    defaultValue: [],
  }),
  "pharmacy.enabled": define({
    label: "Pharmacy counter",
    description:
      "7.X1 (D-159, D-161): medicines are sold at the branch only when this is on and the branch holds a drug licence in force. Off by default.",
    group: "pharmacy",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: false,
  }),
  "pharmacy.prescriptionValidDays": define({
    label: "Prescription valid for",
    description:
      "Days after the prescription's date during which prescription-only medicines may be dispensed against it.",
    group: "pharmacy",
    branchOverride: false,
    schema: z.int().min(1).max(365),
    defaultValue: 30,
  }),
  "pharmacy.minShelfLifeDaysOnReceipt": define({
    label: "Shortest shelf life accepted on receipt",
    description:
      "Medicines that arrive expiring sooner than this many days are refused at goods receipt (0 = only expired stock is refused).",
    group: "pharmacy",
    branchOverride: true,
    schema: z.int().min(0).max(730),
    defaultValue: 90,
  }),
  "pharmacy.requireSupplierLicence": define({
    label: "Buy medicines only from licensed suppliers",
    description:
      "Goods receipts of medicines need the supplier's drug licence on file and in force on the receipt date.",
    group: "pharmacy",
    branchOverride: false,
    schema: z.boolean(),
    defaultValue: true,
  }),
  "pharmacy.returnsRestock": define({
    label: "Returned medicines go back on sale",
    description:
      "Off: medicines a customer returns always go to the damaged location, never back to the shelf.",
    group: "pharmacy",
    branchOverride: true,
    schema: z.boolean(),
    defaultValue: false,
  }),
} as const;

/** Receipt layout of a branch (ORG-06, POS-08): the `receipt.*` settings resolved. */
export interface ReceiptSettingsDto {
  readonly headerText: string;
  readonly footerText: string;
  readonly paperWidthMm: 58 | 80;
  readonly showSavings: boolean;
  readonly showPoints: boolean;
  readonly showCashier: boolean;
  readonly showBarcode: boolean;
  readonly showReceiptLinkQr: boolean;
}

/** Payment set-up of a branch (ORG-07): the `payments.*` settings resolved. */
export interface PaymentSettingsDto {
  readonly enabledMethods: readonly (typeof PAYMENT_METHODS)[number][];
  readonly accounts: readonly PaymentAccount[];
  /** CFD-04: merchant QR images per method, with their URLs. Always set by the API. */
  readonly qrImages?: readonly {
    readonly method: PaymentAccountMethod;
    readonly fileId: string;
    readonly url: string;
  }[];
  /** POS-25 (D-170): the branch has a Bangla QR merchant set up, so the till shows a dynamic QR. */
  readonly dynamicBanglaQr?: boolean;
}

/** Customer display of a branch (CFD-02): the `display.*` settings with image URLs. */
export interface CustomerDisplaySettingsDto {
  readonly logo: { readonly fileId: string; readonly url: string } | null;
  readonly idleImages: readonly { readonly fileId: string; readonly url: string }[];
  readonly idleImageSeconds: number;
}

export type SettingKey = keyof typeof SETTING_DEFINITIONS;
export type SettingValue<K extends SettingKey> = z.output<
  (typeof SETTING_DEFINITIONS)[K]["schema"]
>;

export const SETTING_KEYS = Object.keys(SETTING_DEFINITIONS) as SettingKey[];

export function isSettingKey(value: string): value is SettingKey {
  return Object.hasOwn(SETTING_DEFINITIONS, value);
}

export function settingDefinition(key: SettingKey): SettingDefinition {
  return SETTING_DEFINITIONS[key];
}
