/**
 * Operator guard (T-701): every operator page, server action and route handler calls
 * requireOperator(); permission checks never live in components
 *
 * Route handlers pass request.headers and get ApiErrors for handleRoute: 401 signed out, 404 for
 * an ordinary account (the console doesn't announce itself), 403 for an operator without the
 * permission. Pages and server actions omit the headers and get what a page needs instead:
 * signed out -> /login, otherwise a 404 page for both refusals
 */
import "server-only";
import { notFound, redirect } from "next/navigation";
import {
  operatorRoleOf,
  roleHasPermission,
  type OperatorPermission,
  type OperatorRole,
} from "@/lib/operator-roles";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/server/http/errors";
import { getCurrentUser, type CurrentUser } from "./current-user";

export interface Operator {
  user: CurrentUser;
  role: OperatorRole;
}

// The signed-in operator, or null when signed out or an ordinary account. For pages that only
// change what they show (e.g. the header's Operator link); it checks no permission
export async function getOperator(requestHeaders?: Headers): Promise<Operator | null> {
  const user = await getCurrentUser(requestHeaders);
  const role = operatorRoleOf(user?.role);
  return user && role ? { user, role } : null;
}

export async function requireOperator(
  permission?: OperatorPermission,
  requestHeaders?: Headers,
): Promise<Operator> {
  const isPage = requestHeaders === undefined;
  const user = await getCurrentUser(requestHeaders);
  if (!user) {
    if (isPage) redirect("/login");
    throw new UnauthorizedError();
  }

  const role = operatorRoleOf(user.role);
  if (!role || (permission && !roleHasPermission(role, permission))) {
    if (isPage) notFound();
    throw role ? new ForbiddenError() : new NotFoundError();
  }
  return { user, role };
}
