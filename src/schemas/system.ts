/**
 * Administration (task 8.2, D-230): the export of all master data (ADM-03) and the system health
 * page with its backup log (ADM-05).
 */
import { z } from "zod";
import { instantSchema } from "./common";
import type { TerminalType } from "./org";
import type { BranchRefDto } from "./purchasing";
import {
  BACKUP_KINDS,
  BACKUP_STATUSES,
  MASTER_DATA_EXPORT_FORMATS,
  MASTER_DATA_PERSONAL_MODES,
  MASTER_DATA_TABLES,
  type DATA_CLASSES,
  type HEALTH_AREAS,
  type HEALTH_LEVELS,
  type MASTER_DATA_AREAS,
  type RETENTION_ACTIONS,
  type TERMINAL_HEALTH_STATES,
} from "../constants/system";
export {
  BACKUP_KINDS,
  BACKUP_KIND_LABELS,
  BACKUP_STATUSES,
  DATA_CLASSES,
  DATA_CLASS_LABELS,
  HEALTH_AREAS,
  HEALTH_LEVELS,
  MASTER_DATA_AREAS,
  MASTER_DATA_AREA_LABELS,
  MASTER_DATA_EXPORT_FORMATS,
  MASTER_DATA_PERSONAL_MODES,
  MASTER_DATA_TABLES,
  RETENTION_ACTIONS,
  TERMINAL_HEALTH_STATES,
} from "../constants/system";
export type MasterDataArea = (typeof MASTER_DATA_AREAS)[number];
export type MasterDataTable = (typeof MASTER_DATA_TABLES)[number]["key"];

const MASTER_DATA_TABLE_KEYS = MASTER_DATA_TABLES.map((table) => table.key) as [
  MasterDataTable,
  ...MasterDataTable[],
];
export type MasterDataExportFormat = (typeof MASTER_DATA_EXPORT_FORMATS)[number];
export type MasterDataPersonalMode = (typeof MASTER_DATA_PERSONAL_MODES)[number];

export const masterDataExportQuerySchema = z
  .strictObject({
    format: z.enum(MASTER_DATA_EXPORT_FORMATS).default("xlsx"),
    /** Comma-separated table keys; every master table when left out. */
    tables: z
      .string()
      .optional()
      .transform((value) => (value ? [...new Set(value.split(",").filter(Boolean))] : undefined))
      .pipe(z.array(z.enum(MASTER_DATA_TABLE_KEYS)).min(1).optional()),
    personal: z.enum(MASTER_DATA_PERSONAL_MODES).default("masked"),
  })
  .refine((query) => query.format === "xlsx" || query.tables?.length === 1, {
    error: "A CSV file holds one table; choose exactly one",
    path: ["tables"],
  });
export type MasterDataExportQuery = z.output<typeof masterDataExportQuerySchema>;

export interface MasterDataTableDto {
  readonly key: MasterDataTable;
  readonly area: MasterDataArea;
  readonly label: string;
  readonly rows: number;
}
export type BackupKind = (typeof BACKUP_KINDS)[number];
export type BackupStatus = (typeof BACKUP_STATUSES)[number];

const DESTINATION_MAX = 300;
const NOTE_MAX = 1000;

/** What the backup script (or the person running a restore drill) reports (`pnpm backup:record`). */
export const backupRunInputSchema = z
  .strictObject({
    kind: z.enum(BACKUP_KINDS).default("backup"),
    status: z.enum(BACKUP_STATUSES),
    startedAt: instantSchema,
    finishedAt: instantSchema,
    sizeBytes: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    /** Where the copy went, as a label (bucket and path); never a credential. */
    destination: z.string().trim().min(1).max(DESTINATION_MAX).optional(),
    /** SHA-256 of the dump, hex. */
    checksum: z
      .string()
      .trim()
      .toLowerCase()
      // 64 hex digits: matches "9f86d081…0a08" (64 chars), rejects "9f86d0" and "xyz…".
      // https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B64%7D%24
      .regex(/^[0-9a-f]{64}$/, { error: "Use the 64-character SHA-256 hex digest" })
      .optional(),
    note: z.string().trim().min(1).max(NOTE_MAX).optional(),
  })
  .refine((run) => run.startedAt <= run.finishedAt, {
    error: "Finishes before it starts",
    path: ["finishedAt"],
  })
  .refine((run) => run.status === "succeeded" || run.note !== undefined, {
    error: "Say why it failed",
    path: ["note"],
  });
export type BackupRunInput = z.output<typeof backupRunInputSchema>;

export interface BackupRunDto {
  readonly id: string;
  readonly kind: BackupKind;
  readonly status: BackupStatus;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly sizeBytes: number | null;
  readonly destination: string | null;
  readonly checksum: string | null;
  readonly note: string | null;
}
export type HealthLevel = (typeof HEALTH_LEVELS)[number];
export type HealthArea = (typeof HEALTH_AREAS)[number];

export interface HealthProblemDto {
  readonly area: HealthArea;
  readonly level: Exclude<HealthLevel, "ok">;
  /** Stable code, e.g. `backup_stale`, for links and de-duplicated alerts. */
  readonly code: string;
  readonly message: string;
}
export type TerminalHealthState = (typeof TERMINAL_HEALTH_STATES)[number];

export interface TerminalHealthDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly type: TerminalType;
  readonly branch: BranchRefDto;
  readonly appVersion: string | null;
  readonly lastSeenAt: string | null;
  readonly lastSyncAt: string | null;
  readonly state: TerminalHealthState;
  /** A desktop till that has not synced within the threshold. */
  readonly syncStale: boolean;
}
export type DataClass = (typeof DATA_CLASSES)[number];
export type RetentionAction = (typeof RETENTION_ACTIONS)[number];

/** One retention policy (`GET /system/retention`). */
export interface RetentionPolicyDto {
  readonly key: string;
  readonly dataClass: DataClass;
  readonly label: string;
  readonly description: string;
  readonly tables: readonly string[];
  /** `keep`: never removed by the system; `delete`: rows go; `redact`: personal fields blanked. */
  readonly action: RetentionAction;
  readonly keep: { readonly amount: number; readonly unit: "days" | "months" | "years" };
  /** The field of `security.dataRetention` that sets it; null when fixed (by law). */
  readonly settingField: string | null;
}

/** OPS-06 (D-235): monthly partitions of the large tables moved to the archive tablespace. */
export interface PartitionArchiveDto {
  /** The archive tablespace (`ARCHIVE_TABLESPACE`); null when none is set up. */
  readonly tablespace: string | null;
  /** Months a partition stays on the main tablespace after its month ends (the setting). */
  readonly afterMonths: number;
  /** Partitions already on the archive tablespace. */
  readonly archived: number;
  /** Partitions old enough that the next run moves them (0 when no tablespace is set up). */
  readonly waiting: number;
  /** Partitions old enough to move that stay because a legal hold covers their month (VAT-21). */
  readonly held: number;
}

export interface RetentionOverviewDto {
  readonly policies: readonly RetentionPolicyDto[];
  readonly archive: PartitionArchiveDto;
  /** Active legal holds: their records are skipped by every policy (VAT-21, D-241). */
  readonly activeLegalHolds: number;
  /** The latest `data-retention` run: when, and rows removed or blanked per policy. */
  readonly lastRun: {
    readonly at: string;
    readonly status: "running" | "succeeded" | "failed";
    readonly counts: Readonly<Record<string, number>>;
  } | null;
}

export interface SystemHealthDto {
  readonly checkedAt: string;
  readonly level: HealthLevel;
  readonly problems: readonly HealthProblemDto[];
  readonly api: {
    readonly version: string;
    readonly environment: string;
    readonly startedAt: string;
    readonly uptimeSeconds: number;
  };
  readonly database: {
    readonly latencyMs: number;
    readonly sizeBytes: number;
    /** Null when the API's database role may not read the migration journal. */
    readonly migrationsApplied: number | null;
    readonly lastMigrationAt: string | null;
    /** OPS-06 (D-235): the read replica reports use, when one is set up. */
    readonly replica: {
      readonly configured: boolean;
      /** Seconds behind the main database; null when not set up or not answering. */
      readonly lagSeconds: number | null;
      /** False when the replica lags past its limit or does not answer: reports use the main database. */
      readonly usedForReports: boolean;
    };
  };
  readonly worker: {
    readonly lastRunAt: string | null;
    readonly runningNow: number;
    readonly failedLast24h: number;
    /** Jobs whose latest run failed. */
    readonly failingJobs: readonly { readonly job: string; readonly failedAt: string }[];
  };
  readonly backup: {
    readonly lastSucceededAt: string | null;
    readonly lastRestoreTestAt: string | null;
    readonly recent: readonly BackupRunDto[];
  };
  readonly terminals: {
    readonly total: number;
    readonly online: number;
    readonly offline: number;
    readonly syncStale: number;
    readonly rows: readonly TerminalHealthDto[];
  };
}
