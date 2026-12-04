/**
 * Accounts as the operator console sees them (T-703): search, one account's details, ban, unban
 *
 * Search reads Prisma directly rather than the admin plugin's list-users endpoint, which
 * searches one field at a time and can't count events. Ban and unban write the plugin's own
 * columns (the plugin still refuses a banned account at sign-in), in one transaction with the
 * audit row and the sign-out, so a ban is never saved without its record
 */
import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { recordOperatorAction, type AuditActor } from "@/server/operator/audit";
import { operatorRoleOf, roleHasPermission, type OperatorPermission } from "@/lib/operator-roles";

export const USERS_PER_PAGE = 10;

export interface OperatorUserRow {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: Date;
  // "user", or a staff role. Accounts made before roles existed read as "user"
  role: string;
  // A ban in force now: an expired one doesn't count (the plugin lifts it at the next sign-in)
  banned: boolean;
  events: number;
}

export interface OperatorUserDetail extends OperatorUserRow {
  banReason: string | null;
  banExpires: Date | null;
  // Signed-in sessions, not counting an operator's impersonation
  sessions: number;
}

export interface UserPage {
  users: OperatorUserRow[];
  total: number;
  page: number;
  pageCount: number;
}

const userFields = {
  id: true,
  name: true,
  email: true,
  emailVerified: true,
  createdAt: true,
  role: true,
  banned: true,
  banReason: true,
  banExpires: true,
  _count: { select: { events: true } },
} satisfies Prisma.UserSelect;

type SelectedUser = Prisma.UserGetPayload<{ select: typeof userFields }>;

export function isBanActive(
  user: { banned: boolean | null; banExpires: Date | null },
  now = new Date(),
): boolean {
  return Boolean(user.banned) && (!user.banExpires || user.banExpires > now);
}

function toRow(user: SelectedUser, now: Date): OperatorUserRow {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
    role: user.role ?? "user",
    banned: isBanActive(user, now),
    events: user._count.events,
  };
}

export const operatorUserRepo = {
  // Every staff member whose role has the permission: who gets an email about it (T-806, T-813)
  async staffEmailsWith(permission: OperatorPermission): Promise<string[]> {
    const staff = await prisma.user.findMany({
      where: { role: { not: null }, NOT: { role: "user" } },
      select: { email: true, role: true },
    });
    return staff
      .filter(({ role }) => {
        const operatorRole = operatorRoleOf(role);
        return operatorRole !== null && roleHasPermission(operatorRole, permission);
      })
      .map(({ email }) => email);
  },

  // Newest first. `search` matches part of the email or name, ignoring case
  async search({ search, page }: { search?: string | undefined; page: number }): Promise<UserPage> {
    const term = search?.trim();
    const where: Prisma.UserWhereInput = term
      ? {
          OR: [
            { email: { contains: term, mode: "insensitive" } },
            { name: { contains: term, mode: "insensitive" } },
          ],
        }
      : {};
    const total = await prisma.user.count({ where });
    const pageCount = Math.max(1, Math.ceil(total / USERS_PER_PAGE));
    const current = Math.min(Math.max(1, page), pageCount);
    const users = await prisma.user.findMany({
      where,
      select: userFields,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (current - 1) * USERS_PER_PAGE,
      take: USERS_PER_PAGE,
    });
    const now = new Date();
    return { users: users.map((user) => toRow(user, now)), total, page: current, pageCount };
  },

  async findById(id: string): Promise<OperatorUserDetail | null> {
    const now = new Date();
    const user = await prisma.user.findUnique({ where: { id }, select: userFields });
    if (!user) return null;
    const sessions = await prisma.session.count({
      where: { userId: id, impersonatedBy: null, expiresAt: { gt: now } },
    });
    const active = isBanActive(user, now);
    return {
      ...toRow(user, now),
      banReason: active ? user.banReason : null,
      banExpires: active ? user.banExpires : null,
      sessions,
    };
  },

  // Bans the account and signs it out everywhere. expiresAt null = until lifted
  async ban(
    operator: AuditActor,
    userId: string,
    { reason, expiresAt }: { reason: string; expiresAt: Date | null },
  ): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { banned: true, banReason: reason, banExpires: expiresAt },
      });
      const { count } = await tx.session.deleteMany({ where: { userId } });
      await recordOperatorAction(tx, operator, {
        targetType: "USER",
        targetId: userId,
        action: "user.ban",
        note: reason,
        metadata: { expiresAt: expiresAt?.toISOString() ?? null, sessionsEnded: count },
      });
    });
  },

  async unban(operator: AuditActor, userId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const before = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { banReason: true },
      });
      await tx.user.update({
        where: { id: userId },
        data: { banned: false, banReason: null, banExpires: null },
      });
      await recordOperatorAction(tx, operator, {
        targetType: "USER",
        targetId: userId,
        action: "user.unban",
        metadata: { previousReason: before.banReason },
      });
    });
  },
};
