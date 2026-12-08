/** Requests and responses of /users and /roles (AUTH-07, AUTH-08). */
import { z } from "zod";
import { isPermission } from "../permissions";
import { normalizeBdPhone } from "../phone";
import { passwordInputSchema, passwordSchema, pinSchema } from "./auth";
import {
  activeFilterSchema,
  bdMobileSchema,
  idSchema,
  searchQuerySchema,
  ifUnmodifiedSinceSchema,
  listQuerySchema,
  nonNegativePaisaSchema,
  nullableTextSchema,
  textSchema,
} from "./common";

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

const roleIdsSchema = z
  .array(idSchema)
  .min(1, { error: "Choose at least one role" })
  .max(20)
  .refine((ids) => new Set(ids).size === ids.length, { error: "A role is listed twice" });

const branchIdsSchema = z
  .array(idSchema)
  .max(500)
  .refine((ids) => new Set(ids).size === ids.length, { error: "A branch is listed twice" });

export const createUserBodySchema = z
  .strictObject({
    id: idSchema,
    name: textSchema(120),
    phone: bdMobileSchema.nullable().default(null),
    username: usernameSchema.nullable().default(null),
    email: emailSchema.nullable().default(null),
    roleIds: roleIdsSchema,
    branchIds: branchIdsSchema.default([]),
    /** Without a password a temporary one is generated and returned once. */
    password: passwordSchema.optional(),
  })
  .refine((body) => body.phone !== null || body.username !== null, {
    error: "Give a phone number or a username to sign in with",
    path: ["username"],
  });
export type CreateUserBody = z.input<typeof createUserBodySchema>;

export const updateUserBodySchema = z
  .strictObject({
    name: textSchema(120).optional(),
    phone: bdMobileSchema.nullable().optional(),
    username: usernameSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) =>
      body.name !== undefined ||
      body.phone !== undefined ||
      body.username !== undefined ||
      body.email !== undefined,
    { error: "Nothing to change" },
  );
export type UpdateUserBody = z.input<typeof updateUserBodySchema>;

export const setUserRolesBodySchema = z.strictObject({ roleIds: roleIdsSchema });
export const setUserBranchesBodySchema = z.strictObject({ branchIds: branchIdsSchema });
/**
 * AUTH-11: data scope by region (with its sub-regions) and by legal entity, on top of the user's
 * branches. A grant covers the branches there now and those added later.
 */
export const setUserScopesBodySchema = z.strictObject({
  regionIds: z
    .array(idSchema)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, { error: "A region is listed twice" }),
  legalEntityIds: z
    .array(idSchema)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, { error: "An entity is listed twice" }),
});
export type SetUserScopesBody = z.input<typeof setUserScopesBodySchema>;

export const deactivateUserBodySchema = z.strictObject({ reason: textSchema(500) });
export const resetPasswordBodySchema = z.strictObject({ password: passwordSchema.optional() });
export const setPinBodySchema = z.strictObject({ pin: pinSchema });
export const setOwnPinBodySchema = z.strictObject({
  currentPassword: passwordInputSchema,
  pin: pinSchema,
});

export const userListQuerySchema = listQuerySchema({
  sort: ["name", "createdAt", "lastLoginAt"],
  defaultSort: "name",
  filters: {
    status: activeFilterSchema,
    roleId: idSchema.optional(),
    branchId: idSchema.optional(),
  },
});
export type UserListQuery = z.input<typeof userListQuerySchema>;

/**
 * D-167: the colleague picker (mentions, delegations, task assignees) for staff without
 * `user.view`: active staff who share a branch with the caller, names only.
 */
export const userDirectoryQuerySchema = z.strictObject({
  q: searchQuerySchema,
  branchId: idSchema.optional(),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export interface UserDirectoryEntryDto {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
}

export interface UserRoleRef {
  readonly id: string;
  readonly key: string;
  readonly name: string;
}

export interface UserBranchRef {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface UserListItemDto {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly isActive: boolean;
  readonly isOwner: boolean;
  readonly roles: readonly UserRoleRef[];
  readonly branches: readonly UserBranchRef[];
  readonly lastLoginAt: string | null;
  readonly lockedUntil: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UserDto extends UserListItemDto {
  readonly hasPin: boolean;
  readonly mustChangePassword: boolean;
  readonly passwordChangedAt: string | null;
  readonly pinChangedAt: string | null;
  readonly createdBy: string | null;
  /** AUTH-11: regions and legal entities granted besides branches. Always set by the API. */
  readonly scopes?: {
    readonly regions: readonly {
      readonly id: string;
      readonly code: string;
      readonly name: string;
    }[];
    readonly legalEntities: readonly {
      readonly id: string;
      readonly code: string;
      readonly name: string;
    }[];
  };
}

export interface CreateUserResultDto {
  readonly user: UserDto;
  /** Shown once when the API generated the first password. */
  readonly temporaryPassword?: string;
}

export interface PasswordResetResultDto {
  readonly temporaryPassword?: string;
  readonly endedSessions: number;
}

// ---------------------------------------------------------------------------------------------
// Roles

const permissionListSchema = z
  .array(z.string().refine(isPermission, { error: "Unknown permission" }))
  .max(500);

export const createRoleBodySchema = z.strictObject({
  id: idSchema,
  name: textSchema(60),
  description: nullableTextSchema(300).default(null),
  permissions: permissionListSchema,
});
export type CreateRoleBody = z.input<typeof createRoleBodySchema>;

export const updateRoleBodySchema = z
  .strictObject({
    name: textSchema(60).optional(),
    description: nullableTextSchema(300).optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => body.name !== undefined || body.description !== undefined, {
    error: "Nothing to change",
  });

export const setRolePermissionsBodySchema = z.strictObject({
  permissions: permissionListSchema,
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});

/**
 * D-159 (Q-PR4, Q-P3a): the manual-discount limits a role gives without a manager PIN (PRC-06):
 * per line and per bill, as a percentage and optionally as an amount (null: no amount limit).
 */
export const setRoleDiscountLimitsBodySchema = z.strictObject({
  maxLineDiscountBp: z.int().min(0).max(10_000),
  maxBillDiscountBp: z.int().min(0).max(10_000),
  maxLineDiscountPaisa: nonNegativePaisaSchema.nullable(),
  maxBillDiscountPaisa: nonNegativePaisaSchema.nullable(),
  ifUnmodifiedSince: ifUnmodifiedSinceSchema,
});

export interface RoleDiscountLimitsDto {
  readonly maxLineDiscountBp: number;
  readonly maxBillDiscountBp: number;
  readonly maxLineDiscountPaisa: number | null;
  readonly maxBillDiscountPaisa: number | null;
}

export const roleListQuerySchema = listQuerySchema({
  sort: ["name", "createdAt"],
  defaultSort: "name",
  filters: { status: activeFilterSchema },
});

export interface RoleListItemDto {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  readonly audience: "staff" | "supplier" | "customer" | "investor";
  readonly isSystem: boolean;
  /** The owner role: always every staff permission, never editable. */
  readonly locked: boolean;
  readonly isActive: boolean;
  readonly permissionCount: number;
  readonly userCount: number;
  readonly updatedAt: string;
}

export interface RoleDto extends RoleListItemDto {
  readonly permissions: readonly string[];
  /** Seeded defaults of a system role (for "reset to default" and the matrix diff). */
  readonly defaultPermissions: readonly string[] | null;
  /** D-159: the role's manual-discount limits (staff roles). Always set by the API. */
  readonly discountLimits?: RoleDiscountLimitsDto;
  /** The seeded limits of a system staff role, for "reset to default"; else null. Always set by the API. */
  readonly defaultDiscountLimits?: RoleDiscountLimitsDto | null;
}
