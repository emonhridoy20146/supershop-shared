/**
 * Audit log actions (docs/06-security.md §9). The API writes these keys; the audit viewer shows
 * the labels and filters by them. Add actions; never rename one (they are stored).
 */
export const AUDIT_ACTIONS = {
  "auth.login": "Signed in",
  "auth.login_failed": "Failed sign-in",
  "auth.login_blocked": "Sign-in blocked by lockout",
  "auth.locked": "Account locked after failed sign-ins",
  "auth.logout": "Signed out",
  "auth.password_changed": "Changed own password",
  "auth.pin_changed": "Changed own PIN",
  "auth.session_revoked": "Ended a session",
  "auth.sessions_revoked": "Signed out everywhere",
  "user.created": "Created a user",
  "user.updated": "Edited a user",
  "user.deactivated": "Deactivated a user",
  "user.activated": "Reactivated a user",
  "user.password_reset": "Reset a user's password",
  "user.pin_reset": "Set a user's PIN",
  "user.roles_changed": "Changed a user's roles",
  "user.branches_changed": "Changed a user's branches",
  "user.sessions_revoked": "Ended a user's sessions",
  "role.created": "Created a role",
  "role.updated": "Edited a role",
  "role.permissions_changed": "Changed role permissions",
  "role.archived": "Archived a role",
  "role.restored": "Restored a role",
  "role.reset": "Reset a role to its default permissions",
  "business.updated": "Edited the business profile",
  "branch.created": "Created a branch",
  "branch.updated": "Edited a branch",
  "branch.deactivated": "Deactivated a branch",
  "branch.activated": "Reactivated a branch",
  "region.created": "Created a region",
  "region.updated": "Edited a region",
  "region.deactivated": "Deactivated a region",
  "region.activated": "Reactivated a region",
  "terminal.created": "Created a terminal",
  "terminal.updated": "Edited a terminal",
  "terminal.deactivated": "Deactivated a terminal",
  "terminal.activated": "Reactivated a terminal",
  "setting.changed": "Changed a setting",
  "setting.override_removed": "Removed a branch setting override",
  "number_series.updated": "Edited a number series",
  "file.uploaded": "Uploaded a file",
  "audit.verified": "Verified the audit log",
  "system.seeded": "Seeded base data",
} as const;

export type AuditAction = keyof typeof AUDIT_ACTIONS;

export const AUDIT_ENTITY_TYPES = {
  user: "User",
  role: "Role",
  session: "Session",
  business: "Business profile",
  branch: "Branch",
  region: "Region",
  terminal: "Terminal",
  setting: "Setting",
  number_series: "Number series",
  file: "File",
  audit_log: "Audit log",
  system: "System",
} as const;

export type AuditEntityType = keyof typeof AUDIT_ENTITY_TYPES;

export function isAuditAction(value: string): value is AuditAction {
  return Object.hasOwn(AUDIT_ACTIONS, value);
}

export function isAuditEntityType(value: string): value is AuditEntityType {
  return Object.hasOwn(AUDIT_ENTITY_TYPES, value);
}
