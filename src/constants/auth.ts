/**
 * Zod-free constants of `schemas/auth.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/auth.ts` re-exports them.
 */
/**
 * How a second step is answered: a code by SMS (AUTH-13, AUTH-03), the authenticator app's code
 * (OPS-10) or one of the account's recovery codes (OPS-10).
 */
export const SECOND_STEP_METHODS = ["sms", "totp", "recovery_code"] as const;

/** OPS-10: a recovery code is two groups of five base-32 characters, e.g. `K7QPM-2XWRD`. */
export const RECOVERY_CODE_COUNT = 10;

/** Normalises a typed recovery code: upper case, without spaces or the dash. */
export function normaliseRecoveryCode(code: string): string {
  return code.toUpperCase().replaceAll(/[\s-]/g, "");
}
