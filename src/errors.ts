/**
 * The API response envelope and error codes (docs/04-api-conventions.md §3–§4), shared so every
 * client reacts to the same codes. Add codes; never reuse or rename one.
 */

export const ERROR_CODES = [
  "VALIDATION_FAILED",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "BUSINESS_RULE",
  "UPGRADE_REQUIRED",
  "INTERNAL",
  /** OPS-02 (D-233): a dependency (the database) is not answering; try again shortly. */
  "UNAVAILABLE",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const ERROR_HTTP_STATUS: Readonly<Record<ErrorCode, number>> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  BUSINESS_RULE: 422,
  UPGRADE_REQUIRED: 426,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  UNAVAILABLE: 503,
};

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && (ERROR_CODES as readonly string[]).includes(value);
}

/** One entry of `details` for `VALIDATION_FAILED`: a dotted field path and what is wrong. */
export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
}

/** Why a request answered `409 CONFLICT` (`details.reason`). */
export const CONFLICT_REASONS = {
  /** A unique value is taken; `details.field` names the field. */
  DUPLICATE: "DUPLICATE",
  /** `ifUnmodifiedSince` is older than the stored `updatedAt`. */
  STALE: "STALE",
  /** The document is not in a state that allows the action. */
  INVALID_STATE: "INVALID_STATE",
  /** A create with an existing `id` but a different payload. */
  ID_MISMATCH: "ID_MISMATCH",
} as const;
export type ConflictReason = (typeof CONFLICT_REASONS)[keyof typeof CONFLICT_REASONS];

export interface ApiErrorBody {
  readonly error: {
    readonly code: ErrorCode;
    readonly message: string;
    readonly details?: unknown;
    readonly requestId?: string;
  };
}

export interface ListMeta {
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

export interface ApiData<T> {
  readonly data: T;
}

export interface ApiList<T> {
  readonly data: readonly T[];
  readonly meta: ListMeta;
}
