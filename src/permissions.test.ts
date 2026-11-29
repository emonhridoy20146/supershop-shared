import { describe, expect, it } from "vitest";
import {
  can,
  canAny,
  DEFAULT_ROLE_PERMISSIONS,
  isPermission,
  PERMISSION_GROUPS,
  PERMISSIONS,
  permissionInfo,
  permissionsForAudience,
  resolvePermissions,
  STAFF_PERMISSIONS,
  withRequiredPermissions,
  type Permission,
} from "./permissions";
import { ROLES, STAFF_ROLES, SYSTEM_ROLE_DEFINITIONS, systemRoleDefinition } from "./roles";

describe("permission catalogue", () => {
  it("has unique, well-formed keys", () => {
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
    for (const permission of PERMISSIONS) {
      expect(permission).toMatch(/^[a-z][a-z_]*(\.[a-z][a-z_]*)+$/);
    }
  });

  it("has unique group keys and no empty groups", () => {
    const keys = PERMISSION_GROUPS.map((group) => group.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const group of PERMISSION_GROUPS) expect(group.permissions.length).toBeGreaterThan(0);
  });

  it("labels are sentence case and not empty", () => {
    for (const permission of PERMISSIONS) {
      const { label } = permissionInfo(permission);
      expect(label.length).toBeGreaterThan(3);
      expect(label[0]).toBe(label[0]?.toUpperCase());
      expect(label.endsWith(".")).toBe(false);
    }
  });

  it("requires only known permissions of the same audience and never itself", () => {
    for (const permission of PERMISSIONS) {
      const info = permissionInfo(permission);
      for (const required of info.requires) {
        expect(isPermission(required), `${permission} requires ${required}`).toBe(true);
        expect(required).not.toBe(permission);
        expect(permissionInfo(required).audience).toBe(info.audience);
      }
    }
  });

  it("names the permissions the documentation refers to", () => {
    for (const documented of [
      "cost.view",
      "sale.void",
      "product.price.update",
      "grn.post",
      "credit.limit.update",
      "credit.write_off",
    ]) {
      expect(isPermission(documented), documented).toBe(true);
    }
  });

  it("splits permissions by audience", () => {
    expect(permissionsForAudience("supplier")).toEqual(["supplier_portal.access"]);
    expect(permissionsForAudience("customer")).toEqual(["store.order", "store.account"]);
    expect(STAFF_PERMISSIONS).not.toContain("supplier_portal.access");
    expect(
      STAFF_PERMISSIONS.length +
        permissionsForAudience("supplier").length +
        permissionsForAudience("customer").length,
    ).toBe(PERMISSIONS.length);
  });

  it("rejects unknown permission strings", () => {
    expect(isPermission("sale.void")).toBe(true);
    expect(isPermission("sale.delete")).toBe(false);
    expect(isPermission("")).toBe(false);
    expect(() => permissionInfo("nope.nope" as Permission)).toThrow(RangeError);
  });
});

describe("default role permissions", () => {
  it("defines every system role and only system roles", () => {
    expect(Object.keys(DEFAULT_ROLE_PERMISSIONS).sort()).toEqual([...ROLES].sort());
  });

  it("gives each role only permissions of its own audience", () => {
    for (const role of SYSTEM_ROLE_DEFINITIONS) {
      for (const permission of DEFAULT_ROLE_PERMISSIONS[role.key]) {
        expect(permissionInfo(permission).audience, `${role.key}: ${permission}`).toBe(
          role.audience,
        );
      }
    }
  });

  it("stores every role closed under `requires` and without duplicates", () => {
    for (const role of ROLES) {
      const granted = DEFAULT_ROLE_PERMISSIONS[role];
      expect(new Set(granted).size, role).toBe(granted.length);
      expect([...withRequiredPermissions(granted)].sort(), role).toEqual([...granted].sort());
    }
  });

  it("gives the owner every staff permission", () => {
    expect([...DEFAULT_ROLE_PERMISSIONS.owner].sort()).toEqual([...STAFF_PERMISSIONS].sort());
    expect(systemRoleDefinition("owner").locked).toBe(true);
  });

  it("follows the role summaries in the requirements", () => {
    const { manager, cashier, inventory, accountant, delivery } = DEFAULT_ROLE_PERMISSIONS;
    // Owner only: roles, settings, profit, credit limits, write-off.
    for (const ownerOnly of [
      "role.manage",
      "settings.update",
      "report.profit",
      "credit.limit.update",
      "credit.write_off",
    ] as const) {
      for (const role of [manager, cashier, inventory, accountant, delivery]) {
        expect(role).not.toContain(ownerOnly);
      }
    }
    // Cost and margin: owner, manager, accountant only.
    expect(manager).toContain("cost.view");
    expect(accountant).toContain("cost.view");
    expect(inventory).not.toContain("cost.view");
    expect(cashier).not.toContain("cost.view");
    // Managers approve; cashiers need a manager PIN for returns, voids and overrides.
    expect(manager).toEqual(expect.arrayContaining(["sale.void", "override.discount"]));
    expect(cashier).not.toContain("sale.void");
    expect(cashier).not.toContain("sale.return");
    expect(cashier.some((permission) => permission.startsWith("override."))).toBe(false);
    // Inventory: products but no price approval.
    expect(inventory).toContain("product.update");
    expect(inventory).not.toContain("product.price.update");
    // Accountant is read-only on sales and stock.
    expect(accountant).toContain("sale.view");
    expect(accountant).not.toContain("stock.adjust");
    expect(accountant).not.toContain("pos.access");
    expect(delivery).toEqual(["order.view", "order.deliver"]);
  });
});

describe("AUTH-10 roles", () => {
  const ownerOnly = [
    "role.manage",
    "settings.update",
    "report.profit",
    "credit.limit.update",
    "credit.write_off",
  ] as const;
  const added = [
    "supervisor",
    "area_manager",
    "category_manager",
    "picker",
    "call_centre_agent",
    "vat_officer",
    "compliance_officer",
    "system_admin",
  ] as const;

  it("seeds every additional role as an editable staff role", () => {
    for (const key of added) {
      const definition = systemRoleDefinition(key);
      expect(definition.audience).toBe("staff");
      expect(definition.locked).toBe(false);
      expect(DEFAULT_ROLE_PERMISSIONS[key].length, key).toBeGreaterThan(0);
    }
  });

  it("keeps owner-only permissions with the owner and cost with managers", () => {
    for (const key of added) {
      for (const permission of ownerOnly) {
        expect(DEFAULT_ROLE_PERMISSIONS[key], `${key}: ${permission}`).not.toContain(permission);
      }
      const seesCost = (DEFAULT_ROLE_PERMISSIONS[key] as readonly string[]).includes("cost.view");
      expect(seesCost, key).toBe(key === "area_manager");
    }
  });

  it("gives each role the work its summary describes", () => {
    const roles = DEFAULT_ROLE_PERMISSIONS;
    expect(roles.supervisor).toEqual(
      expect.arrayContaining(["override.void", "override.return", "sale.void", "stock.count"]),
    );
    expect(roles.supervisor).not.toContain("po.approve");
    expect([...roles.area_manager].sort()).toEqual([...roles.manager].sort());
    expect(roles.category_manager).toEqual(
      expect.arrayContaining(["product.price.update", "promotion.manage", "category.manage"]),
    );
    expect(roles.picker).toEqual(["order.view", "order.pick", "product.view", "stock.view"]);
    expect(roles.call_centre_agent).toContain("order.create");
    expect(roles.call_centre_agent).not.toContain("pos.access");
    expect(roles.vat_officer).toEqual(expect.arrayContaining(["vat.export", "vat.note.create"]));
    expect(roles.vat_officer.some((p) => p.endsWith(".create") && !p.startsWith("vat."))).toBe(
      false,
    );
    expect(roles.compliance_officer).toEqual(
      expect.arrayContaining(["audit.view", "audit.verify"]),
    );
    expect(
      roles.compliance_officer.some((p) => /\.(create|update|manage|post|adjust)$/.test(p)),
    ).toBe(false);
    expect(roles.system_admin).toEqual(
      expect.arrayContaining(["user.create", "user.password.reset", "terminal.manage"]),
    );
    expect(
      roles.system_admin.some((p) =>
        ["sale.", "supplier_payment.", "account.", "credit.", "report."].some((prefix) =>
          p.startsWith(prefix),
        ),
      ),
    ).toBe(false);
    expect(STAFF_ROLES).toEqual(expect.arrayContaining([...added]));
  });
});

describe("withRequiredPermissions", () => {
  it("adds required permissions transitively", () => {
    expect([...withRequiredPermissions(["product.import"])].sort()).toEqual(
      ["product.create", "product.import", "product.update", "product.view"].sort(),
    );
    expect([...withRequiredPermissions(["customer.merge"])].sort()).toEqual(
      ["customer.merge", "customer.update", "customer.view"].sort(),
    );
  });

  it("returns an empty set for no permissions", () => {
    expect(withRequiredPermissions([]).size).toBe(0);
  });
});

describe("can / canAny", () => {
  const cashier = new Set<string>(DEFAULT_ROLE_PERMISSIONS.cashier);

  it("checks a single permission against a set or an array", () => {
    expect(can(cashier, "pos.access")).toBe(true);
    expect(can(cashier, "settings.update")).toBe(false);
    expect(can(["pos.access"], "pos.access")).toBe(true);
    expect(can([], "pos.access")).toBe(false);
  });

  it("requires every permission when several are given", () => {
    expect(can(cashier, "pos.access", "shift.operate")).toBe(true);
    expect(can(cashier, "pos.access", "sale.void")).toBe(false);
  });

  it("denies when nothing is granted or nothing is asked", () => {
    expect(can(null, "pos.access")).toBe(false);
    expect(can(undefined, "pos.access")).toBe(false);
    expect(can(cashier)).toBe(false);
    expect(canAny(cashier)).toBe(false);
  });

  it("canAny needs one match", () => {
    expect(canAny(cashier, "sale.void", "pos.access")).toBe(true);
    expect(canAny(cashier, "sale.void", "settings.update")).toBe(false);
    expect(canAny(null, "pos.access")).toBe(false);
  });
});

describe("resolvePermissions", () => {
  it("unions the permissions of several roles", () => {
    const result = resolvePermissions([
      { key: "cashier", permissions: ["pos.access"] },
      { key: "custom-stock", permissions: ["stock.view", "stock.count"] },
    ]);
    expect([...result].sort()).toEqual(["pos.access", "stock.count", "stock.view"]);
  });

  it("gives the owner every staff permission whatever is stored", () => {
    const result = resolvePermissions([{ key: "owner", permissions: [] }]);
    expect(result.size).toBe(STAFF_PERMISSIONS.length);
    expect(result.has("supplier_portal.access")).toBe(false);
  });

  it("ignores unknown permission strings", () => {
    const result = resolvePermissions([
      { key: "custom", permissions: ["pos.access", "made.up", "SALE.VOID"] },
    ]);
    expect([...result]).toEqual(["pos.access"]);
  });

  it("returns nothing for no roles", () => {
    expect(resolvePermissions([]).size).toBe(0);
  });
});
