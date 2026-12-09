/**
 * Credential and contact field rules (docs/06-security.md §1): passwords, PINs, usernames and
 * e-mail addresses. A leaf module with no other schema imports, so a schema that needs one field
 * does not pull in the auth or users modules (05 §11 route budgets). Shared so forms show the
 * same errors the API returns. Checks that need the account (password contains the name …) live
 * in the API.
 */
import { z } from "zod";
import { normalizeBdPhone } from "../phone";
import {
  PASSWORD_MAX_LENGTH,
  STAFF_PASSWORD_MIN_LENGTH,
  isCommonPassword,
  isWeakPin,
} from "../constants/credentials";
export {
  PASSWORD_MAX_LENGTH,
  STAFF_PASSWORD_MIN_LENGTH,
  isCommonPassword,
  isWeakPin,
} from "../constants/credentials";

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

/** A 4–6 digit PIN for POS unlock and manager overrides; never all-same or 1234-style digits. */
export const pinSchema = z
  .string()
  .regex(/^\d{4,6}$/, { error: "Use 4 to 6 digits" })
  .refine((value) => !isWeakPin(value), {
    error: "Avoid repeated or sequential digits such as 1111 or 1234",
  });

/** Lower-case sign-in name; never something that reads as a phone number. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,31}$/, {
    error: "Use 3–32 letters, digits, dots, dashes or underscores, starting with a letter or digit",
  })
  .refine((value) => normalizeBdPhone(value) === null, {
    error: "A username cannot be a phone number",
  });

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ error: "Enter a valid e-mail address" }));
