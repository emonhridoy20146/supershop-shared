/**
 * Cold chain module (task 6.E10, D-156): temperature logging per chiller, freezer or cool box,
 * by hand or from sensors (CLD-01), deviations with alerts and a corrective-action record
 * (CLD-02), and the cool-box check before a delivery order leaves (CLD-03).
 *
 * Temperatures are integer tenths of a degree Celsius (`-185` is −18.5 °C) — never a float.
 */
import { z } from "zod";
import {
  businessDateSchema,
  idSchema,
  instantSchema,
  listQuerySchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import type { BranchRefDto, UserRefDto } from "./purchasing";
import {
  COLD_DEVIATION_KINDS,
  COLD_DEVIATION_SEVERITIES,
  COLD_DEVIATION_STATUSES,
  COLD_DISPATCH_CONDITIONS,
  COLD_PRODUCT_ACTIONS,
  COLD_STOCK_DOCUMENT_TYPES,
  COLD_UNIT_KINDS,
  MAX_TEMPERATURE_DECI,
  MIN_TEMPERATURE_DECI,
  TEMPERATURE_SOURCES,
  type COLD_UNIT_STATES,
} from "../constants/cold-chain";
export {
  COLD_DEVIATION_KINDS,
  COLD_DEVIATION_KIND_LABELS,
  COLD_DEVIATION_SEVERITIES,
  COLD_DEVIATION_STATUSES,
  COLD_DISPATCH_CONDITIONS,
  COLD_PRODUCT_ACTIONS,
  COLD_PRODUCT_ACTION_LABELS,
  COLD_STOCK_DOCUMENT_TYPES,
  COLD_UNIT_DEFAULT_RANGES,
  COLD_UNIT_KINDS,
  COLD_UNIT_KIND_LABELS,
  COLD_UNIT_STATES,
  MAX_TEMPERATURE_DECI,
  MIN_TEMPERATURE_DECI,
  TEMPERATURE_SOURCES,
  breachMarginDeci,
  dispatchRange,
  formatTemperature,
  temperatureBreach,
} from "../constants/cold-chain";

export const temperatureDeciSchema = z
  .int({ error: "Enter the temperature in tenths of a degree" })
  .min(MIN_TEMPERATURE_DECI, { error: "Below −40 °C — check the reading" })
  .max(MAX_TEMPERATURE_DECI, { error: "Above 60 °C — check the reading" });

export type TemperatureBreach = "too_warm" | "too_cold";
export type ColdUnitKind = (typeof COLD_UNIT_KINDS)[number];

const unitSettings = {
  name: textSchema(80),
  minTempDeci: temperatureDeciSchema,
  maxTempDeci: temperatureDeciSchema,
  /** The sensor (logger) id its gateway sends readings under; null for manual logging only. */
  sensorId: nullableTextSchema(80),
  /** A reading is expected at least this often; later than that (plus grace) is a missed log. */
  logIntervalMinutes: z.int().min(5).max(1440),
  /**
   * Sensor readings must stay out of range this long before a deviation opens (door openings and
   * defrost cycles); 0 opens at once. Manual readings always open at once.
   */
  alertDelayMinutes: z.int().min(0).max(240),
  location: nullableTextSchema(120),
  note: nullableTextSchema(500),
};

const rangeOrdered = {
  error: "The highest temperature must be above the lowest",
  path: ["maxTempDeci"],
};

export const createColdUnitBodySchema = z
  .strictObject({
    id: idSchema,
    branchId: idSchema,
    code: textSchema(30),
    kind: z.enum(COLD_UNIT_KINDS),
    ...unitSettings,
    sensorId: unitSettings.sensorId.default(null),
    logIntervalMinutes: unitSettings.logIntervalMinutes.default(240),
    alertDelayMinutes: unitSettings.alertDelayMinutes.default(0),
    location: unitSettings.location.default(null),
    note: unitSettings.note.default(null),
  })
  .refine((body) => body.maxTempDeci > body.minTempDeci, rangeOrdered);

export const updateColdUnitBodySchema = z
  .strictObject({
    ...unitSettings,
    isActive: z.boolean(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { error: "Nothing to change" })
  .refine(
    (body) =>
      body.minTempDeci === undefined ||
      body.maxTempDeci === undefined ||
      body.maxTempDeci > body.minTempDeci,
    rangeOrdered,
  );

export const coldUnitListQuerySchema = listQuerySchema({
  sort: ["code", "name", "kind"],
  defaultSort: "code",
  filters: {
    branchId: idSchema.optional(),
    kind: z.enum(COLD_UNIT_KINDS).optional(),
    active: z.enum(["true", "false", "all"]).default("true"),
  },
});
export type ColdUnitState = (typeof COLD_UNIT_STATES)[number];

export interface ColdUnitDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly code: string;
  readonly name: string;
  readonly kind: ColdUnitKind;
  readonly minTempDeci: number;
  readonly maxTempDeci: number;
  readonly sensorId: string | null;
  readonly logIntervalMinutes: number;
  readonly alertDelayMinutes: number;
  readonly location: string | null;
  readonly note: string | null;
  readonly isActive: boolean;
  readonly state: ColdUnitState;
  readonly lastReading: {
    readonly temperatureDeci: number;
    readonly readAt: string;
    readonly source: TemperatureSource;
  } | null;
  /** When the next reading is due (last reading + interval); null without readings. */
  readonly nextDueAt: string | null;
  readonly openDeviationCount: number;
  readonly createdAt: string;
}
export type TemperatureSource = (typeof TEMPERATURE_SOURCES)[number];

/** A reading taken by hand (thermometer or the unit's display). */
export const logTemperatureBodySchema = z.strictObject({
  id: idSchema,
  unitId: idSchema,
  temperatureDeci: temperatureDeciSchema,
  /** When it was read; defaults to now. At most 24 hours back, never ahead. */
  readAt: instantSchema.optional(),
  /** Photos of the display (`document_attachment` uploads). */
  fileIds: z.array(idSchema).max(3).default([]),
  note: nullableTextSchema(500).default(null),
});

/** A batch from a sensor gateway; replays of the same (sensor, time) are ignored. */
export const sensorReadingsBodySchema = z.strictObject({
  readings: z
    .array(
      z.strictObject({
        sensorId: textSchema(80),
        readAt: instantSchema,
        temperatureDeci: temperatureDeciSchema,
      }),
    )
    .min(1)
    .max(500),
});

export interface SensorReadingsResultDto {
  readonly accepted: number;
  /** Already recorded (same sensor and time). */
  readonly duplicates: number;
  /** Sensor ids no active unit in the caller's branches carries. */
  readonly unknownSensors: readonly string[];
  /** Deviations opened by this batch. */
  readonly deviationsOpened: number;
}

export const temperatureLogQuerySchema = listQuerySchema({
  sort: ["readAt"],
  defaultSort: "-readAt",
  filters: {
    unitId: idSchema.optional(),
    branchId: idSchema.optional(),
    source: z.enum(TEMPERATURE_SOURCES).optional(),
    outOfRange: z.enum(["true", "false"]).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
});

export interface TemperatureLogDto {
  readonly id: string;
  readonly unit: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: BranchRefDto;
  readonly temperatureDeci: number;
  /** The unit's range when it was read. */
  readonly minTempDeci: number;
  readonly maxTempDeci: number;
  readonly breach: TemperatureBreach | null;
  readonly readAt: string;
  readonly source: TemperatureSource;
  readonly recordedBy: UserRefDto | null;
  readonly fileIds: readonly string[];
  readonly note: string | null;
  readonly deviationId: string | null;
}

/** One day's log sheet of a unit: every reading plus the expected slots that were missed. */
export const logSheetQuerySchema = z.strictObject({
  date: businessDateSchema,
});

export interface LogSheetDto {
  readonly unit: ColdUnitDto;
  readonly date: string;
  readonly readings: readonly TemperatureLogDto[];
  readonly minDeci: number | null;
  readonly maxDeci: number | null;
  readonly outOfRangeCount: number;
  /** Gaps longer than the log interval within the day (start, end). */
  readonly gaps: readonly { readonly from: string; readonly to: string }[];
  readonly deviations: readonly ColdDeviationDto[];
}
export type ColdDeviationKind = (typeof COLD_DEVIATION_KINDS)[number];
export type ColdDeviationStatus = (typeof COLD_DEVIATION_STATUSES)[number];
export type ColdDeviationSeverity = (typeof COLD_DEVIATION_SEVERITIES)[number];
export type ColdProductAction = (typeof COLD_PRODUCT_ACTIONS)[number];
export type ColdStockDocumentType = (typeof COLD_STOCK_DOCUMENT_TYPES)[number];

export const acknowledgeDeviationBodySchema = z.strictObject({
  note: nullableTextSchema(500).default(null),
});

export const resolveDeviationBodySchema = z
  .strictObject({
    /** What was done to the unit (repaired, door fixed, defrosted, moved stock…). */
    correctiveAction: textSchema(1000),
    rootCause: nullableTextSchema(500).default(null),
    productAction: z.enum(COLD_PRODUCT_ACTIONS),
    /** The stock adjustment or destruction that wrote the goods off; required when discarded. */
    stockDocument: z
      .strictObject({ type: z.enum(COLD_STOCK_DOCUMENT_TYPES), id: idSchema })
      .nullable()
      .default(null),
    /** Evidence (photos, technician's report). */
    fileIds: z.array(idSchema).max(10).default([]),
  })
  .refine((body) => body.productAction !== "discarded" || body.stockDocument !== null, {
    error: "Link the stock adjustment or destruction that wrote the goods off",
    path: ["stockDocument"],
  });

export const coldDeviationListQuerySchema = listQuerySchema({
  sort: ["openedAt"],
  defaultSort: "-openedAt",
  filters: {
    branchId: idSchema.optional(),
    unitId: idSchema.optional(),
    kind: z.enum(COLD_DEVIATION_KINDS).optional(),
    status: z.enum([...COLD_DEVIATION_STATUSES, "unresolved"]).optional(),
    severity: z.enum(COLD_DEVIATION_SEVERITIES).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
});

export interface ColdDeviationDto {
  readonly id: string;
  readonly number: string;
  readonly unit: { readonly id: string; readonly code: string; readonly name: string };
  readonly branch: BranchRefDto;
  readonly kind: ColdDeviationKind;
  readonly severity: ColdDeviationSeverity;
  readonly status: ColdDeviationStatus;
  readonly minTempDeci: number;
  readonly maxTempDeci: number;
  /** The reading that opened it (null for a missed log). */
  readonly firstReadingDeci: number | null;
  /** The furthest reading from the range while it was open. */
  readonly peakReadingDeci: number | null;
  readonly readingCount: number;
  readonly openedAt: string;
  /** When readings came back into range (or, for a missed log, the next reading came in). */
  readonly backInRangeAt: string | null;
  readonly escalatedAt: string | null;
  readonly acknowledgedAt: string | null;
  readonly acknowledgedBy: UserRefDto | null;
  readonly acknowledgeNote: string | null;
  readonly resolvedAt: string | null;
  readonly resolvedBy: UserRefDto | null;
  readonly correctiveAction: string | null;
  readonly rootCause: string | null;
  readonly productAction: ColdProductAction | null;
  readonly stockDocument: {
    readonly type: ColdStockDocumentType;
    readonly id: string;
    readonly number: string | null;
  } | null;
  readonly fileIds: readonly string[];
}

// Dashboard --------------------------------------------------------------------------------------

export const coldChainDashboardQuerySchema = z.strictObject({
  branchId: idSchema.optional(),
});

export interface ColdChainDashboardDto {
  readonly units: readonly ColdUnitDto[];
  readonly counts: Readonly<Record<ColdUnitState, number>>;
  readonly openDeviations: readonly ColdDeviationDto[];
  /** Readings in the last 24 hours and how many were out of range. */
  readonly last24h: { readonly readings: number; readonly outOfRange: number };
  /** Delivery checks in the last 24 hours and how many failed. */
  readonly dispatchChecks24h: { readonly total: number; readonly failed: number };
}
export type ColdDispatchCondition = (typeof COLD_DISPATCH_CONDITIONS)[number];

export const dispatchCheckConfigSchema = z
  .strictObject({
    /** Refuse to send a delivery order out without a passed check for each cold condition. */
    required: z.boolean(),
    /** A passed check older than this no longer counts. */
    maxAgeMinutes: z.int().min(5).max(480),
    chilledMinDeci: temperatureDeciSchema,
    chilledMaxDeci: temperatureDeciSchema,
    frozenMaxDeci: temperatureDeciSchema,
  })
  .refine((config) => config.chilledMaxDeci > config.chilledMinDeci, {
    error: "The highest chilled temperature must be above the lowest",
    path: ["chilledMaxDeci"],
  });
export type DispatchCheckConfig = z.infer<typeof dispatchCheckConfigSchema>;

export const coldMonitoringConfigSchema = z.strictObject({
  /** A reading this far (tenths of a degree) outside the range makes the deviation critical. */
  criticalMarginDeci: z.int().min(1).max(200),
  /** An open deviation nobody acknowledged by then is escalated to the owner and area managers. */
  escalateAfterMinutes: z.int().min(5).max(1440),
  /** Extra time after a reading falls due before it counts as missed. */
  missedLogGraceMinutes: z.int().min(0).max(240),
});
export type ColdMonitoringConfig = z.infer<typeof coldMonitoringConfigSchema>;

export const recordDispatchCheckBodySchema = z.strictObject({
  id: idSchema,
  orderId: idSchema,
  condition: z.enum(COLD_DISPATCH_CONDITIONS),
  /** The cool box used, if registered. */
  unitId: idSchema.nullable().default(null),
  temperatureDeci: temperatureDeciSchema,
  /** Ice packs or gel packs in the box. */
  coolantPacks: z.int().min(0).max(50).nullable().default(null),
  note: nullableTextSchema(500).default(null),
});

export interface DispatchCheckDto {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly branch: BranchRefDto;
  readonly condition: ColdDispatchCondition;
  readonly unit: { readonly id: string; readonly code: string; readonly name: string } | null;
  readonly temperatureDeci: number;
  readonly minTempDeci: number;
  readonly maxTempDeci: number;
  readonly passed: boolean;
  readonly coolantPacks: number | null;
  readonly note: string | null;
  readonly checkedAt: string;
  readonly checkedBy: UserRefDto | null;
}

/** What an order needs before it can go out, and the checks so far. */
export interface OrderColdCheckDto {
  readonly orderId: string;
  readonly required: boolean;
  readonly maxAgeMinutes: number;
  readonly conditions: readonly {
    readonly condition: ColdDispatchCondition;
    readonly minTempDeci: number;
    readonly maxTempDeci: number;
    /** Lines of the order that need it. */
    readonly items: readonly { readonly variantId: string; readonly name: string }[];
    /** The latest check that still counts (passed and recent enough), if any. */
    readonly validCheckId: string | null;
  }[];
  readonly checks: readonly DispatchCheckDto[];
  /** True when every condition has a valid check (or none is needed). */
  readonly ready: boolean;
}

export const dispatchCheckListQuerySchema = listQuerySchema({
  sort: ["checkedAt"],
  defaultSort: "-checkedAt",
  filters: {
    branchId: idSchema.optional(),
    orderId: idSchema.optional(),
    passed: z.enum(["true", "false"]).optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
});
