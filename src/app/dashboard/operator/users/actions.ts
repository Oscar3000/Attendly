"use server";

/**
 * The operator console's account actions (T-703). Each checks the operator's permission and
 * what they may do to this account, then writes its audit row
 */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getAuth } from "@/server/auth/auth";
import { requireOperator } from "@/server/auth/require-operator";
import { prisma } from "@/server/db/client";
import { recordOperatorAction } from "@/server/operator/audit";
import { getImpersonation, userAccess } from "@/server/operator/user-access";
import { operatorUserRepo } from "@/server/repositories/operator-user.repo";

const DAY = 24 * 60 * 60 * 1000;

export interface BanFormState {
  error?: string;
}

const banSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Give a reason. The user sees it when they try to log in.")
    .max(200, "Keep the reason under 200 characters."),
  // Days, or "indefinitely"
  until: z.enum(["indefinitely", "7", "30"]),
});

const userPath = (userId: string) => `/dashboard/operator/users/${userId}`;

export async function banUser(
  userId: string,
  _state: BanFormState,
  formData: FormData,
): Promise<BanFormState> {
  const operator = await requireOperator({ user: ["ban"] });
  const target = await operatorUserRepo.findById(userId);
  if (!target) notFound();
  const access = userAccess(operator, target);
  if (!access.ban) return { error: access.reason ?? "You can't ban this account." };

  const parsed = banSchema.safeParse({
    reason: formData.get("reason") ?? "",
    until: formData.get("until") ?? "indefinitely",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { reason, until } = parsed.data;

  await operatorUserRepo.ban(operator, userId, {
    reason,
    expiresAt: until === "indefinitely" ? null : new Date(Date.now() + Number(until) * DAY),
  });
  revalidatePath(userPath(userId));
  return {};
}

export async function unbanUser(userId: string): Promise<void> {
  const operator = await requireOperator({ user: ["ban"] });
  const target = await operatorUserRepo.findById(userId);
  if (!target) notFound();

  if (target.banned) await operatorUserRepo.unban(operator, userId);
  revalidatePath(userPath(userId));
}

// Signs the operator in as the account for an hour (the plugin keeps their own session aside
// for End) and opens the account's dashboard
export async function impersonateUser(userId: string): Promise<void> {
  const operator = await requireOperator({ user: ["impersonate"] });
  const target = await operatorUserRepo.findById(userId);
  if (!target) notFound();
  if (!userAccess(operator, target).impersonate) notFound();

  const { session } = await getAuth().api.impersonateUser({
    body: { userId },
    headers: await headers(),
  });
  try {
    await recordOperatorAction(prisma, operator, {
      targetType: "USER",
      targetId: userId,
      action: "user.impersonate.start",
      metadata: { expiresAt: session.expiresAt.toISOString() },
    });
  } catch (error) {
    // Never leave an impersonation running without its record
    await prisma.session.deleteMany({ where: { token: session.token } });
    throw error;
  }
  redirect("/dashboard");
}

// The banner's End control: back to the operator's own session, on the account's console page
export async function endImpersonation(): Promise<void> {
  const requestHeaders = await headers();
  const impersonation = await getImpersonation(requestHeaders);
  if (!impersonation) redirect("/dashboard");

  await getAuth().api.stopImpersonating({ headers: requestHeaders });
  const operator = await operatorUserRepo.findById(impersonation.impersonatedBy);
  await recordOperatorAction(
    prisma,
    { user: { id: impersonation.impersonatedBy }, role: operator?.role ?? "user" },
    { targetType: "USER", targetId: impersonation.user.id, action: "user.impersonate.end" },
  );
  redirect(userPath(impersonation.user.id));
}
