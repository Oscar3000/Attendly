/**
 * Attendly staff (T-704): who has an operator role, changing it, and invites for people without
 * an account yet. Every change writes its audit row in the same transaction
 *
 * There must always be at least one owner. Role changes run serializable, so two owners
 * demoting each other at once can't both succeed and leave none
 */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { recordOperatorAction, type AuditActor } from "@/server/operator/audit";
import { isBanActive } from "@/server/repositories/operator-user.repo";
import { OPERATOR_ROLES, operatorRoleOf, type OperatorRole } from "@/lib/operator-roles";

const DAY = 24 * 60 * 60 * 1000;
export const STAFF_INVITE_DAYS = 7;

export const hashStaffToken = (token: string) => createHash("sha256").update(token).digest("hex");

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: OperatorRole;
  // The newest of their own sessions still on record (signing out deletes a session), or null
  lastSignIn: Date | null;
}

export interface PendingInvite {
  id: string;
  email: string;
  role: OperatorRole;
  createdAt: Date;
  expiresAt: Date;
  invitedBy: string | null;
}

// Why a change was refused, in words for the owner
export class StaffChangeError extends Error {}

// Accounts whose role column holds an operator role. The column is one role in practice, but
// the plugin allows a comma-separated list, so match each operator role inside it
const staffWhere = (role?: OperatorRole): Prisma.UserWhereInput => ({
  OR: (role ? [role] : OPERATOR_ROLES).map((value) => ({ role: { contains: value } })),
});

type Db = Prisma.TransactionClient;

async function ownerCount(db: Db): Promise<number> {
  const owners = await db.user.findMany({ where: staffWhere("owner"), select: { role: true } });
  return owners.filter((user) => operatorRoleOf(user.role) === "owner").length;
}

const ROLE_ORDER: Record<OperatorRole, number> = { owner: 0, admin: 1, support: 2 };

export const staffRepo = {
  // Owners first, then admins, then support; by name within a role
  async list(): Promise<StaffMember[]> {
    const users = await prisma.user.findMany({
      where: staffWhere(),
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        sessions: {
          where: { impersonatedBy: null },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { createdAt: true },
        },
      },
    });
    return users
      .flatMap((user) => {
        const role = operatorRoleOf(user.role);
        if (!role) return [];
        const { id, name, email } = user;
        return [{ id, name, email, role, lastSignIn: user.sessions[0]?.createdAt ?? null }];
      })
      .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name));
  },

  // An account by email, for "Add staff member": null when there is none
  async findAccountByEmail(email: string) {
    const user = await prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } },
      select: { id: true, name: true, email: true, role: true, banned: true, banExpires: true },
    });
    return user && { ...user, banned: isBanActive(user) };
  },

  /**
   * Gives an account a staff role, changes it, or (role null) removes it. Returns the role it
   * had. Refuses removing or demoting the last owner, and a banned account
   */
  async setRole(
    operator: AuditActor,
    userId: string,
    role: OperatorRole | null,
  ): Promise<{ previous: OperatorRole | null }> {
    return prisma.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { role: true, banned: true, banExpires: true },
        });
        if (!user) throw new StaffChangeError("There's no account with that id.");
        const previous = operatorRoleOf(user.role);
        if (previous === role) {
          throw new StaffChangeError(
            role ? `They're already ${articled(role)}.` : "They aren't on the staff.",
          );
        }
        if (role && isBanActive(user)) {
          throw new StaffChangeError("This account is banned. Lift the ban first.");
        }
        if (previous === "owner" && (await ownerCount(tx)) <= 1) {
          throw new StaffChangeError(
            "There must always be at least one owner. Make someone else an owner first.",
          );
        }

        await tx.user.update({ where: { id: userId }, data: { role: role ?? "user" } });
        await recordOperatorAction(tx, operator, {
          targetType: "STAFF",
          targetId: userId,
          action: !previous ? "staff.add" : role ? "staff.change-role" : "staff.remove",
          metadata: { from: previous, to: role },
        });
        return { previous };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  },

  // Pending invites (not accepted, revoked or expired), newest first
  async listInvites(now = new Date()): Promise<PendingInvite[]> {
    const invites = await prisma.staffInvite.findMany({
      where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
        expiresAt: true,
        invitedBy: { select: { name: true } },
      },
    });
    return invites.flatMap(({ invitedBy, role, ...invite }) => {
      const operatorRole = operatorRoleOf(role);
      return operatorRole
        ? [{ ...invite, role: operatorRole, invitedBy: invitedBy?.name ?? null }]
        : [];
    });
  },

  /**
   * Invites an email with no account. Revokes any earlier pending invite for it, so only the
   * newest link works. Returns the token for the link; it can't be read back later
   */
  async invite(
    operator: AuditActor,
    email: string,
    role: OperatorRole,
  ): Promise<{ invite: PendingInvite; token: string }> {
    const token = randomBytes(32).toString("base64url");
    const address = email.trim().toLowerCase();
    const now = new Date();
    const invite = await prisma.$transaction(async (tx) => {
      await tx.staffInvite.updateMany({
        where: { email: address, acceptedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      const created = await tx.staffInvite.create({
        data: {
          email: address,
          role,
          tokenHash: hashStaffToken(token),
          invitedById: operator.user.id,
          expiresAt: new Date(now.getTime() + STAFF_INVITE_DAYS * DAY),
        },
        select: { id: true, email: true, createdAt: true, expiresAt: true },
      });
      await recordOperatorAction(tx, operator, {
        targetType: "STAFF",
        targetId: created.id,
        action: "staff.invite",
        metadata: { email: address, role },
      });
      return created;
    });
    return { invite: { ...invite, role, invitedBy: null }, token };
  },

  // Stops a pending invite's link working. False when it was already used, revoked or gone
  async revokeInvite(operator: AuditActor, inviteId: string): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.staffInvite.updateMany({
        where: { id: inviteId, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (count === 0) return false;
      await recordOperatorAction(tx, operator, {
        targetType: "STAFF",
        targetId: inviteId,
        action: "staff.invite.revoke",
      });
      return true;
    });
  },

  // The invite behind a link: "pending" while it can be accepted, undefined for a token never
  // issued, otherwise why it can't
  async findInvite(token: string, now = new Date()) {
    const invite = await prisma.staffInvite.findUnique({
      where: { tokenHash: hashStaffToken(token) },
      select: {
        id: true,
        email: true,
        role: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        invitedBy: { select: { name: true, email: true } },
      },
    });
    const role = operatorRoleOf(invite?.role);
    if (!invite || !role) return undefined;
    const status = invite.acceptedAt
      ? ("accepted" as const)
      : invite.revokedAt
        ? ("revoked" as const)
        : invite.expiresAt <= now
          ? ("expired" as const)
          : ("pending" as const);
    return { id: invite.id, email: invite.email, role, status, invitedBy: invite.invitedBy };
  },

  /**
   * Accepts a pending invite for the signed-in account, which must have the invite's email.
   * Audited as the new staff member, in their new role
   */
  async acceptInvite(
    token: string,
    user: { id: string; email: string },
  ): Promise<{ role: OperatorRole; invitedBy: { name: string; email: string } | null }> {
    return prisma.$transaction(
      async (tx) => {
        const now = new Date();
        const invite = await tx.staffInvite.findUnique({
          where: { tokenHash: hashStaffToken(token) },
          select: {
            id: true,
            email: true,
            role: true,
            acceptedAt: true,
            revokedAt: true,
            expiresAt: true,
            invitedById: true,
            invitedBy: { select: { name: true, email: true } },
          },
        });
        const role = operatorRoleOf(invite?.role);
        if (!invite || !role || invite.acceptedAt || invite.revokedAt || invite.expiresAt <= now) {
          throw new StaffChangeError("This invite can't be used any more.");
        }
        if (invite.email !== user.email.toLowerCase()) {
          throw new StaffChangeError(`This invite is for ${invite.email}.`);
        }
        const account = await tx.user.findUniqueOrThrow({
          where: { id: user.id },
          select: { role: true, banned: true, banExpires: true },
        });
        if (isBanActive(account)) throw new StaffChangeError("This account is banned.");
        const previous = operatorRoleOf(account.role);
        // Never lower a role: an owner who opens an old admin invite stays an owner
        const granted = previous && ROLE_ORDER[previous] <= ROLE_ORDER[role] ? previous : role;
        if (granted !== previous) {
          await tx.user.update({ where: { id: user.id }, data: { role: granted } });
        }
        await tx.staffInvite.update({ where: { id: invite.id }, data: { acceptedAt: now } });
        await recordOperatorAction(
          tx,
          { user: { id: user.id }, role: granted },
          {
            targetType: "STAFF",
            targetId: user.id,
            action: "staff.invite.accept",
            metadata: {
              inviteId: invite.id,
              invitedById: invite.invitedById,
              from: previous,
              to: granted,
            },
          },
        );
        return { role: granted, invitedBy: invite.invitedBy };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  },
};

export const articled = (role: OperatorRole) =>
  role === "owner" || role === "admin" ? `an ${role}` : `a ${role}`;
