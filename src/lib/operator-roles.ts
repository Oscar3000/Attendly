/**
 * Attendly staff roles (Phase 7), built with the Better Auth admin plugin's access control
 * Shared by the server (getAuth, requireOperator) and the auth client, so no `server-only`
 *
 * Ordinary accounts have the plugin's default `user` role, which grants nothing. Every
 * operator role is also one of the plugin's "admin roles", so impersonating an operator needs
 * `user: ["impersonate-admins"]`, which no role has: operators can never impersonate each other
 */
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";

export const operatorStatements = {
  // The plugin's own: user (list, get, ban, impersonate, set-role, ...) and session
  ...defaultStatements,
  vendor: ["read", "verify", "suspend"],
  placement: ["read", "grant"],
  report: ["read", "resolve"],
  staff: ["read", "manage"],
  // Pricing and refunds
  billing: ["manage"],
  audit: ["read"],
} as const;

export const operatorAc = createAccessControl(operatorStatements);

// Everything, including managing staff and billing; not impersonating other operators
const owner = operatorAc.newRole({
  user: [
    "create",
    "list",
    "set-role",
    "ban",
    "impersonate",
    "delete",
    "set-password",
    "set-email",
    "get",
    "update",
  ],
  session: ["list", "revoke", "delete"],
  vendor: ["read", "verify", "suspend"],
  placement: ["read", "grant"],
  report: ["read", "resolve"],
  staff: ["read", "manage"],
  billing: ["manage"],
  audit: ["read"],
});

// Runs the platform day to day: verify, suspend, grant placements, ban and impersonate users
const admin = operatorAc.newRole({
  user: ["list", "get", "ban", "impersonate"],
  session: ["list", "revoke"],
  vendor: ["read", "verify", "suspend"],
  placement: ["read", "grant"],
  report: ["read", "resolve"],
  audit: ["read"],
});

// Reads everything and answers reports; can't ban or impersonate (T-703)
const support = operatorAc.newRole({
  user: ["list", "get"],
  session: ["list"],
  vendor: ["read"],
  placement: ["read"],
  report: ["read", "resolve"],
  audit: ["read"],
});

// Every account that isn't staff
const user = operatorAc.newRole({ user: [], session: [] });

export const OPERATOR_ROLES = ["owner", "admin", "support"] as const;
export type OperatorRole = (typeof OPERATOR_ROLES)[number];

export const roles = { owner, admin, support, user };

// What each role may do, in words for the console (T-702). Keep in step with the roles above
export const OPERATOR_ROLE_SUMMARIES: Record<OperatorRole, { label: string; summary: string }> = {
  owner: {
    label: "Owner",
    summary:
      "Everything an admin can do, plus managing staff, pricing and refunds. There is always at least one owner.",
  },
  admin: {
    label: "Admin",
    summary:
      "Verifies and suspends vendors, grants placements, resolves reports, and bans or impersonates users.",
  },
  support: {
    label: "Support",
    summary:
      "Reads everything in the console and resolves reports. Can't ban, impersonate or change anything else.",
  },
};

// e.g. { vendor: ["verify"] }: every listed action is required
export type OperatorPermission = {
  [Resource in keyof typeof operatorStatements]?: readonly (typeof operatorStatements)[Resource][number][];
};

// The operator role in a user's `role` column, or null for an ordinary account. The plugin
// stores several roles comma-separated; Attendly gives each account one
export function operatorRoleOf(role: string | null | undefined): OperatorRole | null {
  const found = (role ?? "")
    .split(",")
    .map((value) => value.trim())
    .find((value): value is OperatorRole => (OPERATOR_ROLES as readonly string[]).includes(value));
  return found ?? null;
}

export function roleHasPermission(role: OperatorRole, permission: OperatorPermission): boolean {
  return roles[role].authorize(permission).success;
}
