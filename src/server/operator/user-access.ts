/**
 * What an operator may do to one account (T-703), and the impersonation in progress, if any.
 * Pages use these to choose what to show; the server actions check them again
 */
import "server-only";
import { headers } from "next/headers";
import { operatorRoleOf, roleHasPermission } from "@/lib/operator-roles";
import { getAuth } from "@/server/auth/auth";
import type { Operator } from "@/server/auth/require-operator";
import type { OperatorUserRow } from "@/server/repositories/operator-user.repo";

export interface UserAccess {
  ban: boolean;
  impersonate: boolean;
  // Why neither is offered, when the operator's role would allow them
  reason?: string;
}

export function userAccess(operator: Operator, target: OperatorUserRow): UserAccess {
  const canBan = roleHasPermission(operator.role, { user: ["ban"] });
  const canImpersonate = roleHasPermission(operator.role, { user: ["impersonate"] });
  if (!canBan && !canImpersonate) return { ban: false, impersonate: false };

  if (target.id === operator.user.id) {
    return { ban: false, impersonate: false, reason: "This is your own account." };
  }
  // Staff are managed on the Staff page (T-704); the plugin refuses impersonating them too
  if (operatorRoleOf(target.role)) {
    return {
      ban: false,
      impersonate: false,
      reason: "Staff accounts can't be banned or impersonated.",
    };
  }
  // A banned account can't have a session, so there's nothing to sign in as
  return { ban: canBan, impersonate: canImpersonate && !target.banned };
}

export interface Impersonation {
  user: { id: string; name: string; email: string };
  // The operator's user id
  impersonatedBy: string;
  expiresAt: Date;
  // Whole minutes until it ends by itself, at least 1
  minutesLeft: number;
}

// The impersonation the current session is, or null for an ordinary session or none
export async function getImpersonation(requestHeaders?: Headers): Promise<Impersonation | null> {
  // Read headers before getAuth(), as getCurrentUser() does
  const sessionHeaders = requestHeaders ?? (await headers());
  const result = await getAuth().api.getSession({ headers: sessionHeaders });
  const impersonatedBy = result?.session.impersonatedBy;
  if (!result || !impersonatedBy) return null;

  const { id, name, email } = result.user;
  const { expiresAt } = result.session;
  const minutesLeft = Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 60_000));
  return { user: { id, name, email }, impersonatedBy, expiresAt, minutesLeft };
}
