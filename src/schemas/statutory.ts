import { z } from "zod";
import { businessDateSchema, textSchema } from "./common";

/**
 * ORG-14: statutory parameters — rates, thresholds, return calendar and labour-law values that the
 * law sets and the government changes by date. Each is a series of values with the date it takes
 * effect; the value in force on a date is the latest one effective on or before it. The defaults
 * are the values known when the system was built; the owner (or their VAT consultant) keeps them
 * current from the gazette and SROs.
 */

export const STATUTORY_GROUPS = ["vat", "vds", "tds", "thresholds", "calendar", "labour"] as const;
export type StatutoryGroup = (typeof STATUTORY_GROUPS)[number];

export const STATUTORY_GROUP_LABELS: Readonly<Record<StatutoryGroup, string>> = {
  vat: "VAT rates",
  vds: "VAT deducted at source",
  tds: "Tax deducted at source",
  thresholds: "Thresholds",
  calendar: "Return calendar",
  labour: "Labour law",
};

/** rate_bp: basis points; paisa: money; days/months/count: whole numbers; day_of_month: 1–28. */
export const STATUTORY_KINDS = [
  "rate_bp",
  "paisa",
  "days",
  "months",
  "day_of_month",
  "count",
] as const;
export type StatutoryKind = (typeof STATUTORY_KINDS)[number];

export interface StatutoryDefinition {
  readonly label: string;
  readonly description: string;
  readonly group: StatutoryGroup;
  readonly kind: StatutoryKind;
  readonly defaultValue: number;
}

const define = (definition: StatutoryDefinition) => definition;

export const STATUTORY_DEFINITIONS = {
  "vat.standardRateBp": define({
    label: "Standard VAT rate",
    description: "VAT on most goods and services.",
    group: "vat",
    kind: "rate_bp",
    defaultValue: 1500,
  }),
  "vat.turnoverTaxRateBp": define({
    label: "Turnover tax rate",
    description:
      "For businesses under the VAT registration threshold that enlist for turnover tax.",
    group: "vat",
    kind: "rate_bp",
    defaultValue: 400,
  }),
  "vds.supplyOfGoodsRateBp": define({
    label: "VDS on supply of goods",
    description: "VAT a withholding entity deducts at source when it buys goods.",
    group: "vds",
    kind: "rate_bp",
    defaultValue: 750,
  }),
  "vds.serviceRateBp": define({
    label: "VDS on services",
    description:
      "VAT deducted at source on services the business buys (rent, security, transport).",
    group: "vds",
    kind: "rate_bp",
    defaultValue: 1500,
  }),
  "tds.supplyOfGoodsRateBp": define({
    label: "TDS on supply of goods",
    description: "Income tax deducted at source from a supplier's payment above the TDS threshold.",
    group: "tds",
    kind: "rate_bp",
    defaultValue: 500,
  }),
  "tds.rentRateBp": define({
    label: "TDS on house and shop rent",
    description: "Income tax deducted at source from rent paid.",
    group: "tds",
    kind: "rate_bp",
    defaultValue: 500,
  }),
  "tds.thresholdPaisa": define({
    label: "TDS threshold",
    description: "Payments to a supplier above this amount have tax deducted at source.",
    group: "tds",
    kind: "paisa",
    defaultValue: 5_000_000,
  }),
  "vat.registrationThresholdPaisa": define({
    label: "VAT registration threshold (annual turnover)",
    description: "Annual turnover above which VAT registration is compulsory.",
    group: "thresholds",
    kind: "paisa",
    defaultValue: 3_000_000_000,
  }),
  "vat.bankPaymentThresholdPaisa": define({
    label: "Bank payment for input credit",
    description:
      "A purchase above this amount must be paid through a bank (or MFS) to keep its input VAT credit.",
    group: "thresholds",
    kind: "paisa",
    defaultValue: 10_000_000,
  }),
  "vat.mushak610ThresholdPaisa": define({
    label: "Mushak-6.10 invoice threshold",
    description: "Sales and purchase invoices above this amount are listed in Mushak-6.10.",
    group: "thresholds",
    kind: "paisa",
    defaultValue: 20_000_000,
  }),
  "vat.noteRecipientThresholdPaisa": define({
    label: "Credit/debit note recipient details",
    description: "Notes whose VAT effect exceeds this carry the recipient's name, address and BIN.",
    group: "thresholds",
    kind: "paisa",
    defaultValue: 500_000,
  }),
  "vat.returnDueDay": define({
    label: "VAT return (Mushak-9.1) due day",
    description: "The return for a month is due by this day of the next month.",
    group: "calendar",
    kind: "day_of_month",
    defaultValue: 15,
  }),
  "vat.inputClaimMonths": define({
    label: "Input credit claim deadline (tax periods)",
    description: "Input VAT must be claimed within this many tax periods after the invoice month.",
    group: "calendar",
    kind: "months",
    defaultValue: 4,
  }),
  "vat.bankPaymentDays": define({
    label: "Days to pay a large purchase through a bank",
    description:
      "After this many days unpaid through a bank, a large purchase's credit is taken back.",
    group: "calendar",
    kind: "days",
    defaultValue: 120,
  }),
  "tds.returnDueDay": define({
    label: "TDS return due day",
    description: "Tax deducted in a month is deposited and reported by this day of the next month.",
    group: "calendar",
    kind: "day_of_month",
    defaultValue: 15,
  }),
  "labour.weeklyHours": define({
    label: "Normal working hours per week",
    description: "Hours above this are overtime.",
    group: "labour",
    kind: "count",
    defaultValue: 48,
  }),
  "labour.overtimeRateBp": define({
    label: "Overtime pay rate",
    description: "Overtime pay as a share of the ordinary hourly rate (20,000 = double).",
    group: "labour",
    kind: "rate_bp",
    defaultValue: 20_000,
  }),
  "labour.festivalBonusesPerYear": define({
    label: "Festival bonuses per year",
    description: "Festival bonuses a permanent worker gets each year.",
    group: "labour",
    kind: "count",
    defaultValue: 2,
  }),
  "labour.casualLeaveDays": define({
    label: "Casual leave days per year",
    description: "Paid casual leave each year.",
    group: "labour",
    kind: "days",
    defaultValue: 10,
  }),
  "labour.sickLeaveDays": define({
    label: "Sick leave days per year",
    description: "Paid sick leave each year.",
    group: "labour",
    kind: "days",
    defaultValue: 14,
  }),
  "labour.earnedLeaveDivisor": define({
    label: "Earned leave: days worked per day of leave",
    description: "A worker earns one day of annual leave for this many days worked.",
    group: "labour",
    kind: "count",
    defaultValue: 18,
  }),
  "labour.wageDueWorkingDays": define({
    label: "Wages due within (working days)",
    description: "A month's wages are paid within this many working days after it ends.",
    group: "labour",
    kind: "days",
    defaultValue: 7,
  }),
  "labour.finalDuesWorkingDays": define({
    label: "Final dues within (working days)",
    description: "Dues on separation are paid within this many working days of the last day.",
    group: "labour",
    kind: "days",
    defaultValue: 30,
  }),
  "labour.festivalBonusMinServiceMonths": define({
    label: "Festival bonus: months of service",
    description: "Continuous service a worker needs on the bonus month to get a festival bonus.",
    group: "labour",
    kind: "months",
    defaultValue: 12,
  }),
  "labour.benefitDaysResignationShort": define({
    label: "Service benefit on resignation (5 to 10 years)",
    description: "Days of basic wage per completed year of service.",
    group: "labour",
    kind: "days",
    defaultValue: 14,
  }),
  "labour.benefitDaysResignationLong": define({
    label: "Service benefit on resignation (10 years or more)",
    description: "Days of basic wage per completed year of service.",
    group: "labour",
    kind: "days",
    defaultValue: 30,
  }),
  "labour.benefitDaysTermination": define({
    label: "Service benefit on termination by the employer",
    description: "Days of basic wage per completed year of service.",
    group: "labour",
    kind: "days",
    defaultValue: 30,
  }),
  "labour.benefitDaysRetirement": define({
    label: "Service benefit on retirement",
    description: "Days of basic wage per completed year of service.",
    group: "labour",
    kind: "days",
    defaultValue: 30,
  }),
  "labour.benefitDaysDeath": define({
    label: "Service benefit on death in service",
    description: "Days of basic wage per completed year of service, paid to the nominee.",
    group: "labour",
    kind: "days",
    defaultValue: 30,
  }),
  "labour.benefitDaysDismissal": define({
    label: "Compensation on dismissal for misconduct",
    description: "Days of basic wage per completed year of service (one year or more).",
    group: "labour",
    kind: "days",
    defaultValue: 15,
  }),
} as const satisfies Record<string, StatutoryDefinition>;

export type StatutoryKey = keyof typeof STATUTORY_DEFINITIONS;
export const STATUTORY_KEYS = Object.keys(STATUTORY_DEFINITIONS) as [
  StatutoryKey,
  ...StatutoryKey[],
];

export function statutoryValueSchema(kind: StatutoryKind) {
  switch (kind) {
    case "rate_bp":
      return z.int().min(0).max(100_000);
    case "paisa":
      return z.int().min(0).max(1_000_000_000_000);
    case "day_of_month":
      return z.int().min(1).max(28);
    default:
      return z.int().min(0).max(3650);
  }
}

/** The value in force on `date`: the latest entry effective on or before it, else the default. */
export function statutoryValueOn(
  key: StatutoryKey,
  date: string,
  entries: readonly { readonly effectiveFrom: string; readonly value: number }[],
): number {
  let best: { effectiveFrom: string; value: number } | null = null;
  for (const entry of entries) {
    if (entry.effectiveFrom <= date && (!best || entry.effectiveFrom > best.effectiveFrom))
      best = entry;
  }
  return best ? best.value : STATUTORY_DEFINITIONS[key].defaultValue;
}

export const createStatutoryValueBodySchema = z.strictObject({
  key: z.enum(STATUTORY_KEYS),
  effectiveFrom: businessDateSchema,
  value: z.int(),
  /** The gazette, SRO or circular it comes from. */
  source: textSchema(200),
});

export const statutoryValueParamsSchema = z.strictObject({ id: z.uuid() });

export interface StatutoryEntryDto {
  readonly id: string;
  readonly key: StatutoryKey;
  readonly effectiveFrom: string;
  readonly value: number;
  readonly source: string;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
}

export interface StatutoryParameterDto extends StatutoryDefinition {
  readonly key: StatutoryKey;
  /** In force today. */
  readonly value: number;
  readonly effectiveFrom: string | null;
  /** The next change already entered, if any. */
  readonly upcoming: StatutoryEntryDto | null;
  readonly history: readonly StatutoryEntryDto[];
}
