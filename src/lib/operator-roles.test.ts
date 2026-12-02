import { describe, expect, it } from "vitest";
import { operatorRoleOf, roleHasPermission, roles } from "./operator-roles";

describe("operatorRoleOf", () => {
  it("reads a staff role", () => {
    expect(operatorRoleOf("owner")).toBe("owner");
    expect(operatorRoleOf("admin")).toBe("admin");
    expect(operatorRoleOf("support")).toBe("support");
  });

  it("is null for ordinary accounts, including those made before roles existed", () => {
    expect(operatorRoleOf("user")).toBeNull();
    expect(operatorRoleOf(null)).toBeNull();
    expect(operatorRoleOf(undefined)).toBeNull();
    expect(operatorRoleOf("")).toBeNull();
    expect(operatorRoleOf("Owner")).toBeNull();
  });

  it("finds the staff role in the plugin's comma-separated form", () => {
    expect(operatorRoleOf("user, support")).toBe("support");
  });
});

describe("roleHasPermission", () => {
  it("lets only the owner manage staff and billing", () => {
    expect(roleHasPermission("owner", { staff: ["manage"] })).toBe(true);
    expect(roleHasPermission("owner", { billing: ["manage"] })).toBe(true);
    for (const role of ["admin", "support"] as const) {
      expect(roleHasPermission(role, { staff: ["manage"] })).toBe(false);
      expect(roleHasPermission(role, { billing: ["manage"] })).toBe(false);
      expect(roleHasPermission(role, { user: ["set-role"] })).toBe(false);
    }
  });

  it("lets owner and admin verify, suspend, grant placements, ban and impersonate", () => {
    for (const role of ["owner", "admin"] as const) {
      expect(
        roleHasPermission(role, {
          vendor: ["verify", "suspend"],
          placement: ["grant"],
          user: ["ban", "impersonate"],
        }),
      ).toBe(true);
    }
  });

  it("lets support read everything and resolve reports, nothing more", () => {
    expect(
      roleHasPermission("support", {
        user: ["list", "get"],
        vendor: ["read"],
        placement: ["read"],
        report: ["read", "resolve"],
        audit: ["read"],
      }),
    ).toBe(true);
    expect(roleHasPermission("support", { user: ["ban"] })).toBe(false);
    expect(roleHasPermission("support", { user: ["impersonate"] })).toBe(false);
    expect(roleHasPermission("support", { vendor: ["verify"] })).toBe(false);
    expect(roleHasPermission("support", { placement: ["grant"] })).toBe(false);
  });

  it("needs every listed action", () => {
    expect(roleHasPermission("support", { report: ["read"], vendor: ["suspend"] })).toBe(false);
  });

  it("never lets a role impersonate another operator", () => {
    for (const role of ["owner", "admin", "support"] as const) {
      expect(roleHasPermission(role, { user: ["impersonate-admins"] })).toBe(false);
    }
  });

  it("gives the ordinary user role nothing", () => {
    expect(roles.user.authorize({ user: ["list"] }).success).toBe(false);
    expect(roles.user.authorize({ audit: ["read"] }).success).toBe(false);
  });
});
