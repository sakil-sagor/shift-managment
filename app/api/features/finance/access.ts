import { getSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import { HTTPException } from "hono/http-exception";

export type Tx = Prisma.TransactionClient;

export async function requireAdminId(): Promise<string> {
  const session = await getSession();

  if (!session?.user?.id) {
    throw new HTTPException(401, { message: "Unauthorized" });
  }

  if (session.user.role !== "admin") {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  return session.user.id;
}

export async function requireMemberProfileId(): Promise<string> {
  const session = await getSession();

  if (!session?.user?.id) {
    throw new HTTPException(401, { message: "Unauthorized" });
  }

  if (session.user.role === "admin") {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  if (session.user.role !== "member") {
    throw new HTTPException(404, { message: "Member profile not found" });
  }

  const profile = await prisma.member_profiles.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });

  if (!profile) {
    throw new HTTPException(404, { message: "Member profile not found" });
  }

  return profile.id;
}

export async function setActor(tx: Tx, actorUserId: string) {
  await tx.$executeRaw`SELECT set_config('app.user_id', ${actorUserId}, true)`;
}

export async function writeAudit(
  tx: Tx,
  input: {
    actorUserId: string;
    action: string;
    entityType: string;
    entityId: string;
    before?: Prisma.InputJsonObject;
    after: Prisma.InputJsonObject;
  },
) {
  await tx.audit_logs.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      ...(input.before ? { before: input.before } : {}),
      after: input.after,
    },
  });
}

export function rethrowFinance(error: unknown): never {
  if (error instanceof HTTPException) {
    throw error;
  }

  const message = error instanceof Error ? error.message : "";

  if (message.includes("invalid input value for enum") || message.includes("Expected FundKind")) {
    throw new HTTPException(409, {
      message: "Apply the Phase 8 ledger migration before posting rental or remaining funds.",
    });
  }

  if (
    message.includes("financial_periods_no_overlap") ||
    message.includes("exclusion constraint") ||
    message.includes("23P01")
  ) {
    throw new HTTPException(409, {
      message: "This Glovo account already has a financial period covering those dates.",
    });
  }

  if (message.includes("wallet balance cannot be negative") || message.includes("fund balance cannot be negative")) {
    throw new HTTPException(409, { message: "The balance is too low for this operation." });
  }

  if (message.includes("append-only") || message.includes("is immutable") || message.includes("are frozen")) {
    throw new HTTPException(409, { message: "This financial record cannot be changed." });
  }

  if (message.includes("voided financial period must reverse")) {
    throw new HTTPException(409, {
      message: "The period cannot be voided until every posted ledger entry is reversed.",
    });
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const target = Array.isArray(error.meta?.target) ? error.meta.target.join(" ") : String(error.meta?.target ?? "");

    if (target.includes("effectiveFrom")) {
      throw new HTTPException(409, { message: "A rule version already starts at that time." });
    }

    if (target.includes("idempotencyKey")) {
      throw new HTTPException(409, { message: "This ledger entry was already posted." });
    }

    if (target.includes("workReportId") || target.includes("shiftAssignmentId")) {
      throw new HTTPException(409, { message: "This work report already has a proxy payment." });
    }

    throw new HTTPException(409, { message: "This financial record already exists." });
  }

  throw error;
}
