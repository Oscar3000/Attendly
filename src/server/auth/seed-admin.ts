/**
 * Seed helpers for npm run db:seed
 * seedAdmin creates an account through signUpEmail, so the password is hashed and stored on
 * Account like any other sign-up (T-204); seedOperatorOwner makes an account the first operator
 * owner (T-701), since nobody can grant a role before an owner exists
 */
import "server-only";
import { prisma } from "@/server/db/client";
import { getAuth } from "./auth";

export interface AdminSeed {
  email: string;
  password: string;
  name: string;
}

// Idempotent: an existing user is left alone, including their password
export async function seedAdmin({
  email,
  password,
  name,
}: AdminSeed): Promise<"created" | "exists"> {
  // Checked up front because sign-up hides duplicates once email verification is required (T-207)
  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (existing) return "exists";

  await getAuth().api.signUpEmail({ body: { email, password, name } });
  return "created";
}

// Gives an existing account the owner role. Idempotent; replaces any other role it had
export async function seedOperatorOwner(email: string): Promise<"promoted" | "already owner"> {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user)
    throw new Error(`No account with the email ${email}: sign up first, or set ADMIN_EMAIL`);
  if (user.role === "owner") return "already owner";

  await prisma.user.update({ where: { id: user.id }, data: { role: "owner" } });
  return "promoted";
}
