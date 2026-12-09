/**
 * Credential rules (docs/06-security.md §1). Shared so forms show the same errors the API
 * returns. Checks that need the account (password contains the name …) live in the API.
 */
import { z } from "zod";
import { bdMobileSchema } from "./common";

export const STAFF_PASSWORD_MIN_LENGTH = 10;
/** argon2 accepts longer input, but nobody types this much; it also caps hashing cost. */
export const PASSWORD_MAX_LENGTH = 128;

/** Small list of common passwords long enough to pass the length rule (compared case-insensitively). */
const COMMON_PASSWORDS = new Set([
  "0123456789",
  "1234567890",
  "0987654321",
  "9876543210",
  "1111111111",
  "1234512345",
  "1234567891",
  "12345678910",
  "123456789a",
  "a123456789",
  "1q2w3e4r5t",
  "1qaz2wsx3edc",
  "qwertyuiop",
  "qwerty1234",
  "qwerty12345",
  "qwerty123456",
  "asdfghjkl1",
  "asdfghjkl;",
  "zxcvbnm123",
  "abcdefghij",
  "abc1234567",
  "abcd123456",
  "password12",
  "password123",
  "password1234",
  "password@123",
  "passw0rd123",
  "p@ssw0rd123",
  "iloveyou12",
  "iloveyou123",
  "welcome123",
  "welcome@123",
  "letmein123",
  "changeme12",
  "changeme123",
  "admin12345",
  "admin@1234",
  "admin@12345",
  "administrator",
  "superadmin",
  "superadmin1",
  "supershop1",
  "supershop123",
  "bangladesh",
  "bangladesh1",
  "bangladesh123",
  "dhaka12345",
  "dhaka123456",
  "allahuakbar",
  "alhamdulillah",
  "bismillah123",
  "football123",
  "cricket123",
  "computer123",
  "internet123",
  "sunshine123",
  "monkey12345",
  "dragon12345",
  "princess123",
  "trustno1234",
]);

function isRepeatedCharacter(value: string): boolean {
  return value.length > 0 && [...value].every((character) => character === value[0]);
}

export function isCommonPassword(password: string): boolean {
  return COMMON_PASSWORDS.has(password.toLowerCase()) || isRepeatedCharacter(password);
}

/** A staff (or supplier) password. Not trimmed: spaces are allowed and significant. */
export const passwordSchema = z
  .string()
  .min(STAFF_PASSWORD_MIN_LENGTH, {
    error: `Use at least ${STAFF_PASSWORD_MIN_LENGTH} characters`,
  })
  .max(PASSWORD_MAX_LENGTH, { error: `Use at most ${PASSWORD_MAX_LENGTH} characters` })
  .refine((value) => !isCommonPassword(value), {
    error: "This password is too common. Choose one that is harder to guess.",
  });

/** A password typed to log in or to confirm an action: only bounded, never policy-checked. */
export const passwordInputSchema = z
  .string()
  .min(1, { error: "Enter your password" })
  .max(PASSWORD_MAX_LENGTH, { error: `Use at most ${PASSWORD_MAX_LENGTH} characters` });

function isStraightSequence(digits: string): boolean {
  const steps = new Set<number>();
  for (let index = 1; index < digits.length; index += 1) {
    steps.add(Number(digits[index]) - Number(digits[index - 1]));
  }
  return steps.size === 1 && (steps.has(1) || steps.has(-1));
}

export function isWeakPin(pin: string): boolean {
  return isRepeatedCharacter(pin) || isStraightSequence(pin);
}

/** A 4–6 digit PIN for POS unlock and manager overrides; never all-same or 1234-style digits. */
export const pinSchema = z
  .string()
  .regex(/^\d{4,6}$/, { error: "Use 4 to 6 digits" })
  .refine((value) => !isWeakPin(value), {
    error: "Avoid repeated or sequential digits such as 1111 or 1234",
  });

// ---------------------------------------------------------------------------------------------
// Requests and responses of /auth (docs/04-api-conventions.md)

export const SESSION_CLIENTS = ["web", "desktop", "mobile"] as const;
export type SessionClient = (typeof SESSION_CLIENTS)[number];

/** AUTH-03: a remembered-device token is 43 base64url characters (32 random bytes). */
const TRUSTED_DEVICE_TOKEN_MIN = 32;
const TRUSTED_DEVICE_TOKEN_MAX = 128;

/** Staff sign-in with a phone number or a username (AUTH-01). */
export const loginBodySchema = z.strictObject({
  identifier: z
    .string()
    .trim()
    .min(1, { error: "Enter your phone number or username" })
    .max(100, { error: "Use at most 100 characters" }),
  password: passwordInputSchema,
  /** `web` gets an httpOnly cookie; `desktop` and `mobile` get a bearer token. */
  client: z.enum(SESSION_CLIENTS).default("web"),
  /**
   * AUTH-05: `supplier` signs in a supplier-portal user by phone or e-mail; `staff` (default) by
   * phone or username. A phone may belong to a staff member and a supplier user at once (D-027).
   */
  audience: z.enum(["staff", "supplier", "investor"]).default("staff"),
  /**
   * AUTH-03 (D-228): the remembered-device token the desktop or mobile app was given after an SMS
   * code; the browser sends it as an httpOnly cookie instead.
   */
  deviceToken: z.string().min(TRUSTED_DEVICE_TOKEN_MIN).max(TRUSTED_DEVICE_TOKEN_MAX).optional(),
});
export type LoginBody = z.input<typeof loginBodySchema>;

/**
 * How a second step is answered: a code by SMS (AUTH-13, AUTH-03), the authenticator app's code
 * (OPS-10) or one of the account's recovery codes (OPS-10).
 */
export const SECOND_STEP_METHODS = ["sms", "totp", "recovery_code"] as const;
export type SecondStepMethod = (typeof SECOND_STEP_METHODS)[number];

/** OPS-10: a recovery code is two groups of five base-32 characters, e.g. `K7QPM-2XWRD`. */
export const RECOVERY_CODE_COUNT = 10;
const RECOVERY_CODE_LENGTH = 10;
const CHALLENGE_MIN = 32;
const CHALLENGE_MAX = 128;

/**
 * AUTH-13: a supplier-portal sign-in is two-step. A correct password answers with this instead of
 * a session, and a 6-digit code goes by SMS to the account's mobile number. OPS-10: a staff
 * account with an authenticator app answers with `methods` including `totp`, a `challenge` to send
 * back, and no SMS until asked for (`POST /auth/login/sms-code`).
 */
export interface SecondStepRequiredDto {
  readonly twoStep: true;
  /** The number the code went to, masked; null when no SMS was sent. */
  readonly phoneHint: string | null;
  readonly expiresAt: string;
  readonly resendAfterSeconds: number;
  /** AUTH-03: days the device may be remembered after the code (0: the option is off). */
  readonly rememberDeviceDays: number;
  /** OPS-10: the ways this step may be answered, the expected one first. */
  readonly methods: readonly SecondStepMethod[];
  /** OPS-10: sent back with the verify (and the SMS fallback) for an authenticator sign-in. */
  readonly challenge: string | null;
}

/** Normalises a typed recovery code: upper case, without spaces or the dash. */
export function normaliseRecoveryCode(code: string): string {
  return code.toUpperCase().replaceAll(/[\s-]/g, "");
}

/** AUTH-13: the second step — the same identifier and the code from the SMS. */
export const loginVerifyBodySchema = z
  .strictObject({
    identifier: z.string().trim().min(1).max(100),
    code: z.string().trim().min(1, { error: "Enter the code" }).max(20),
    client: z.enum(SESSION_CLIENTS).default("web"),
    /** The sign-in the first step was for (FRN-05 investors, AUTH-03 staff). */
    audience: z.enum(["supplier", "investor", "staff"]).default("supplier"),
    /** AUTH-03: skip the code on this device next time (staff only; off when the days are 0). */
    rememberDevice: z.boolean().default(false),
    /** OPS-10: how the code was obtained (SMS by default). */
    method: z.enum(SECOND_STEP_METHODS).default("sms"),
    /** OPS-10: the challenge an authenticator sign-in answered with. */
    challenge: z.string().min(CHALLENGE_MIN).max(CHALLENGE_MAX).optional(),
  })
  .superRefine((body, issue) => {
    // Six digits: matches "042917", rejects "42917" and "04291a".
    // https://regex101.com/?regex=%5E%5Cd%7B6%7D%24
    const sixDigits = /^\d{6}$/;
    if (body.method !== "recovery_code" && !sixDigits.test(body.code)) {
      issue.addIssue({ code: "custom", path: ["code"], message: "Enter the 6-digit code" });
    }
    if (
      body.method === "recovery_code" &&
      normaliseRecoveryCode(body.code).length !== RECOVERY_CODE_LENGTH
    ) {
      issue.addIssue({ code: "custom", path: ["code"], message: "Enter a recovery code" });
    }
    if (body.method !== "sms" && (body.audience !== "staff" || !body.challenge)) {
      issue.addIssue({
        code: "custom",
        path: ["challenge"],
        message: "Sign in with your password first",
      });
    }
  });

/** OPS-10: the authenticator is not at hand — send the sign-in code by SMS instead. */
export const loginSmsCodeBodySchema = z.strictObject({
  identifier: z.string().trim().min(1).max(100),
  challenge: z.string().min(CHALLENGE_MIN).max(CHALLENGE_MAX),
});
export type LoginSmsCodeBody = z.input<typeof loginSmsCodeBodySchema>;

/** OPS-10: where the caller's two-factor sign-in stands. */
export interface SecondFactorStatusDto {
  readonly totpEnabled: boolean;
  readonly enabledAt: string | null;
  /** A role of the account must use the authenticator app. */
  readonly required: boolean;
  /** This session may only set the authenticator up until it is done. */
  readonly enrolmentPending: boolean;
  readonly recoveryCodesLeft: number;
  /** Whether the SMS code may stand in for the authenticator. */
  readonly smsFallback: boolean;
}

/** OPS-10: setting up the authenticator starts with the password. */
export const totpStartBodySchema = z.strictObject({ password: passwordInputSchema });

/** OPS-10: the secret to add to the authenticator app (shown once, until confirmed). */
export interface TotpEnrolmentDto {
  readonly secret: string;
  /** `otpauth://totp/…` for a QR code. */
  readonly otpauthUrl: string;
  readonly issuer: string;
  readonly account: string;
}

const totpCodeSchema = z.string().regex(/^\d{6}$/, { error: "Enter the 6-digit code" });

/** OPS-10: the first code from the app switches it on and returns the recovery codes. */
export const totpConfirmBodySchema = z.strictObject({ code: totpCodeSchema });

/** OPS-10: new recovery codes need a current authenticator code; the old ones stop working. */
export const recoveryCodesBodySchema = z.strictObject({ code: totpCodeSchema });

/** OPS-10: the recovery codes, shown once. */
export interface RecoveryCodesDto {
  readonly codes: readonly string[];
}

/** OPS-10: switching the authenticator off needs the password and a current code. */
export const totpDisableBodySchema = z.strictObject({
  password: passwordInputSchema,
  code: totpCodeSchema,
});

/** OPS-10: an administrator clears a lost authenticator; the user sets it up again. */
export const secondFactorResetBodySchema = z.strictObject({
  reason: z.string().trim().min(3).max(500),
});

/** AUTH-03: a device the caller confirmed with a code and asked to be remembered. */
export interface TrustedDeviceDto {
  readonly id: string;
  readonly createdAt: string;
  readonly lastUsedAt: string | null;
  readonly expiresAt: string;
}
export type LoginVerifyBody = z.input<typeof loginVerifyBodySchema>;

/** AUTH-04: a customer asks for a sign-in code by SMS. */
export const otpRequestBodySchema = z.strictObject({
  phone: bdMobileSchema,
});

/** AUTH-04: the customer signs in with the code; a first sign-in may give a name. */
export const otpVerifyBodySchema = z.strictObject({
  phone: bdMobileSchema,
  code: z.string().regex(/^\d{6}$/, { error: "Enter the 6-digit code" }),
  client: z.enum(["web", "mobile"]).default("web"),
  name: z.string().trim().min(1).max(80).optional(),
});

/** The same answer whether or not the number belongs to a customer (docs/06 §1). */
export interface OtpRequestResultDto {
  readonly expiresAt: string;
  /** Seconds before another code may be asked for. */
  readonly resendAfterSeconds: number;
}

export const changePasswordBodySchema = z.strictObject({
  currentPassword: passwordInputSchema,
  newPassword: passwordSchema,
});
export type ChangePasswordBody = z.input<typeof changePasswordBodySchema>;

export const revokeAllSessionsBodySchema = z.strictObject({
  /** Keep the session making this request signed in (default). */
  keepCurrent: z.boolean().default(true),
});

export interface MeBranchDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface MeDto {
  readonly user: {
    readonly id: string;
    readonly type: "staff" | "supplier" | "customer" | "investor";
    readonly name: string;
    readonly username: string | null;
    readonly phone: string | null;
    readonly email: string | null;
    readonly mustChangePassword: boolean;
    readonly hasPin: boolean;
    /** OPS-10: the authenticator app is set up. */
    readonly totpEnabled: boolean;
    /** OPS-10: this session may only set the authenticator up (a role requires it). */
    readonly totpEnrolmentRequired: boolean;
    readonly lastLoginAt: string | null;
  };
  /** For the app shell: the shop's name and logo. */
  readonly business: { readonly name: string; readonly logoUrl: string | null };
  readonly roles: readonly { readonly id: string; readonly key: string; readonly name: string }[];
  readonly permissions: readonly string[];
  readonly isOwner: boolean;
  /** Active branches the user may act in (every active branch for an owner). */
  readonly branches: readonly MeBranchDto[];
  readonly session: {
    readonly id: string;
    readonly client: SessionClient;
    readonly createdAt: string;
    readonly expiresAt: string;
  };
  /** AUTH-04: a customer's own record; null for staff and suppliers. Always set by the API. */
  readonly customer?: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly phone: string | null;
  } | null;
  /**
   * OPS-08: set while a support user views the system as this user (show a permanent banner with
   * a "Stop" button); everything is read-only meanwhile. Always set by the API.
   */
  readonly impersonation?: {
    readonly id: string;
    readonly by: { readonly id: string; readonly name: string };
    readonly endsAt: string;
  } | null;
}

/** Sign-in result. `token` is present only for desktop and mobile clients. */
export interface LoginResultDto extends MeDto {
  readonly token?: string;
}

export interface SessionDto {
  readonly id: string;
  readonly client: SessionClient;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly expiresAt: string;
  readonly current: boolean;
}
