/**
 * Typed settings (docs/03-database.md `settings`). The API validates every stored value with the
 * schema here; clients read the same definitions to render the settings screens.
 *
 * The seed writes each default as a global row, so later changes to a default in code never
 * silently change a running shop. Values whose definition allows it can be overridden per
 * branch. Keys are never renamed; add new ones in the task that needs them.
 */
import { z } from "zod";

export type SettingGroup = "sales" | "credit" | "pos" | "purchasing" | "inventory" | "loyalty";

export interface SettingDefinition<S extends z.ZodType = z.ZodType> {
  readonly label: string;
  readonly description: string;
  readonly group: SettingGroup;
  /** A branch may override the global value. */
  readonly branchOverride: boolean;
  readonly schema: S;
  readonly defaultValue: z.output<S>;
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
  "credit.offlineCapPaisa": define({
    label: "Offline credit cap per customer",
    description: "Most credit a desktop POS may give one customer while offline.",
    group: "credit",
    branchOverride: false,
    schema: z.int().min(0).max(100_000_000),
    defaultValue: 200_000,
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
  "loyalty.expiryMonths": define({
    label: "Points expire after (months)",
    description:
      "Points not used within this many months of earning expire, oldest first. 0 = never.",
    group: "loyalty",
    branchOverride: false,
    schema: z.int().min(0).max(120),
    defaultValue: 12,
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
} as const;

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
