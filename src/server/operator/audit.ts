/**
 * The operator audit trail (T-702). recordOperatorAction() is the only code that writes
 * OperatorAction rows, and nothing deletes them
 *
 * Call it with the transaction that makes the change, so a change is never saved without its
 * row (and a failed audit write rolls the change back):
 *
 *   await prisma.$transaction(async (tx) => {
 *     await tx.vendor.update({ ... });
 *     await recordOperatorAction(tx, operator, { targetType: "VENDOR", targetId, action: "vendor.verify" });
 *   });
 */
import "server-only";
import type { OperatorAction, OperatorTargetType, Prisma } from "@prisma/client";
import type { Operator } from "@/server/auth/require-operator";

export interface OperatorActionInput {
  targetType: OperatorTargetType;
  targetId: string;
  // "<target>.<verb>", e.g. "vendor.verify", "user.ban"
  action: `${string}.${string}`;
  note?: string | undefined;
  // Whatever later reading needs: the reason, the old and new values, an expiry
  metadata?: Prisma.InputJsonObject | undefined;
}

export async function recordOperatorAction(
  db: Prisma.TransactionClient,
  operator: Operator,
  { targetType, targetId, action, note, metadata }: OperatorActionInput,
): Promise<OperatorAction> {
  return db.operatorAction.create({
    data: {
      operatorId: operator.user.id,
      // The role at the time: it can change or be removed later
      role: operator.role,
      targetType,
      targetId,
      action,
      note: note?.trim() || null,
      metadata: metadata ?? {},
    },
  });
}
