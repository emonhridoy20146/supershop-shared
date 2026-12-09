import { z } from "zod";
import { businessDateSchema, textSchema } from "./common";
import {
  STATUTORY_KEYS,
  type STATUTORY_DEFINITIONS,
  type STATUTORY_GROUPS,
  type STATUTORY_KINDS,
} from "../constants/statutory";
export {
  STATUTORY_DEFINITIONS,
  STATUTORY_GROUPS,
  STATUTORY_GROUP_LABELS,
  STATUTORY_KEYS,
  STATUTORY_KINDS,
  statutoryValueOn,
} from "../constants/statutory";
export type StatutoryGroup = (typeof STATUTORY_GROUPS)[number];
export type StatutoryKind = (typeof STATUTORY_KINDS)[number];

export interface StatutoryDefinition {
  readonly label: string;
  readonly description: string;
  readonly group: StatutoryGroup;
  readonly kind: StatutoryKind;
  readonly defaultValue: number;
}

export type StatutoryKey = keyof typeof STATUTORY_DEFINITIONS;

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
