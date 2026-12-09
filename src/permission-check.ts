/**
 * Permission checks (8.5, D-237): a leaf module with no runtime imports, so a client that only
 * checks a user's grants (the web session provider) does not load the permission catalogue.
 * `permissions.ts` and the package index re-export these names.
 */
import type { Permission } from "./permissions";

/** A user's granted permissions, as delivered by the API (`/auth/me`) or loaded per request. */
export type PermissionGrants = ReadonlySet<string> | readonly string[];

function holds(granted: PermissionGrants, permission: Permission): boolean {
  return "has" in granted ? granted.has(permission) : granted.includes(permission);
}

/** True when every one of `required` is granted. With no grants at all, nothing is allowed. */
export function can(
  granted: PermissionGrants | null | undefined,
  ...required: readonly Permission[]
): boolean {
  if (!granted || required.length === 0) return false;
  return required.every((permission) => holds(granted, permission));
}

/** True when at least one of `required` is granted. */
export function canAny(
  granted: PermissionGrants | null | undefined,
  ...required: readonly Permission[]
): boolean {
  if (!granted) return false;
  return required.some((permission) => holds(granted, permission));
}
