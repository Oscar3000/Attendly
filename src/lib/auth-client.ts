/**
 * Better Auth client for client components (sign-up, login, sign-out, operator actions)
 * Talks to the same origin at Better Auth's default basePath (/api/auth)
 */
import { createAuthClient } from "better-auth/react";
import { adminClient } from "better-auth/client/plugins";
import { operatorAc, roles } from "@/lib/operator-roles";

export const authClient = createAuthClient({
  plugins: [adminClient({ ac: operatorAc, roles })],
});
