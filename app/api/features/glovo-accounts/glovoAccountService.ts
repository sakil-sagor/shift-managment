import { getPaginationQuery } from "@/app/api/lib/pagination";
import {
  encryptGlovoPassword,
  GlovoCredentialKeyError,
} from "@/lib/glovo-credentials";
import { getSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import type { GlovoAccountStatus } from "@/prisma/generated/enums";
import type {
  CreateGlovoAccountInput,
  GlovoAccountListQuery,
  GlovoAccountStatusInput,
  UpdateGlovoAccountInput,
} from "@/schema/glovoAccountSchema";
import { HTTPException } from "hono/http-exception";

const glovoAccountPublicSelect = {
  id: true,
  label: true,
  externalCourierId: true,
  loginUsername: true,
  status: true,
  notes: true,
  credentialUpdatedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

type PublicGlovoAccount = Prisma.glovo_accountsGetPayload<{
  select: typeof glovoAccountPublicSelect;
}>;

type AccountTransaction = Prisma.TransactionClient;

function normalizeOptional(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function auditSnapshot(account: PublicGlovoAccount): Prisma.InputJsonObject {
  return {
    label: account.label,
    externalCourierId: account.externalCourierId,
    loginUsername: account.loginUsername,
    status: account.status,
    notes: account.notes,
    credentialUpdatedAt: account.credentialUpdatedAt?.toISOString() ?? null,
  };
}

function credentialAudit(
  account: PublicGlovoAccount,
  includeChangeFlag: boolean,
): Prisma.InputJsonObject {
  return {
    loginUsername: account.loginUsername,
    credentialUpdatedAt: account.credentialUpdatedAt?.toISOString() ?? null,
    ...(includeChangeFlag ? { credentialsUpdated: true } : {}),
  };
}

async function requireActorId(): Promise<string> {
  const session = await getSession();

  if (!session?.user?.id) {
    throw new HTTPException(401, { message: "Unauthorized" });
  }

  if (session.user.role !== "admin") {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  return session.user.id;
}

function listWhere(
  query: GlovoAccountListQuery,
): Prisma.glovo_accountsWhereInput {
  const term = query.search?.trim();
  const status =
    query.status === "active" || query.status === "inactive"
      ? query.status
      : undefined;
  const statusFilter = status ? { status } : {};

  if (!term) {
    return statusFilter;
  }

  return {
    ...statusFilter,
    OR: [
      { label: { contains: term, mode: "insensitive" } },
      { externalCourierId: { contains: term, mode: "insensitive" } },
      { loginUsername: { contains: term, mode: "insensitive" } },
    ],
  };
}

function encryptPassword(password: string): string {
  try {
    return encryptGlovoPassword(password);
  } catch (error) {
    if (error instanceof GlovoCredentialKeyError) {
      throw new HTTPException(503, {
        message: "Glovo credential key is not configured",
      });
    }

    throw error;
  }
}

function uniqueTarget(error: Prisma.PrismaClientKnownRequestError): string {
  const target = error.meta?.target;

  if (Array.isArray(target)) {
    return target.map((field) => String(field)).join(" ");
  }

  if (typeof target === "string") {
    return target;
  }

  return "";
}

function rethrowWriteError(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    const target = uniqueTarget(error);

    if (target.includes("loginUsername")) {
      throw new HTTPException(409, {
        message: "A Glovo account with this login username already exists",
      });
    }

    if (target.includes("externalCourierId")) {
      throw new HTTPException(409, {
        message: "A Glovo account with this courier ID already exists",
      });
    }

    throw new HTTPException(409, {
      message: "A Glovo account with these details already exists",
    });
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2004"
  ) {
    throw new HTTPException(400, {
      message: "Login username and password must be set together",
    });
  }

  throw error;
}

async function findAccount(id: string): Promise<PublicGlovoAccount> {
  const account = await prisma.glovo_accounts.findUnique({
    where: { id },
    select: glovoAccountPublicSelect,
  });

  if (!account) {
    throw new HTTPException(404, { message: "Glovo account not found" });
  }

  return account;
}

async function writeAudit(
  tx: AccountTransaction,
  input: {
    actorUserId: string;
    action: string;
    entityId: string;
    before?: Prisma.InputJsonObject;
    after: Prisma.InputJsonObject;
  },
) {
  await tx.audit_logs.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: "glovo_accounts",
      entityId: input.entityId,
      ...(input.before ? { before: input.before } : {}),
      after: input.after,
    },
  });
}

export const glovoAccountService = {
  getAccounts: async (query: GlovoAccountListQuery) => {
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where = listWhere(query);

    const [data, total] = await prisma.$transaction([
      prisma.glovo_accounts.findMany({
        where,
        select: glovoAccountPublicSelect,
        skip,
        take,
        orderBy: { createdAt: "desc" },
      }),
      prisma.glovo_accounts.count({ where }),
    ]);

    return {
      data,
      meta: {
        page,
        limit,
        total,
      },
    };
  },

  getAccount: async (id: string) => {
    return findAccount(id);
  },

  createAccount: async (input: CreateGlovoAccountInput) => {
    const actorUserId = await requireActorId();
    const credentialCiphertext = encryptPassword(input.password);
    const credentialUpdatedAt = new Date();

    try {
      return await prisma.$transaction(async (tx) => {
        const account = await tx.glovo_accounts.create({
          data: {
            label: input.label,
            loginUsername: input.loginUsername,
            externalCourierId: normalizeOptional(input.externalCourierId) ?? null,
            notes: normalizeOptional(input.notes) ?? null,
            credentialCiphertext,
            credentialUpdatedAt,
            status: "active",
          },
          select: glovoAccountPublicSelect,
        });

        await writeAudit(tx, {
          actorUserId,
          action: "glovo_account.created",
          entityId: account.id,
          after: auditSnapshot(account),
        });

        return account;
      });
    } catch (error) {
      rethrowWriteError(error);
    }
  },

  updateAccount: async (id: string, input: UpdateGlovoAccountInput) => {
    const actorUserId = await requireActorId();
    const existing = await findAccount(id);
    const nextUsername =
      input.loginUsername === undefined
        ? existing.loginUsername
        : input.loginUsername;
    const settingPassword =
      typeof input.password === "string" && input.password.length > 0;
    const hasCredentials = existing.credentialUpdatedAt !== null;

    if (nextUsername && !hasCredentials && !settingPassword) {
      throw new HTTPException(400, {
        message: "A password is required when setting a login username",
      });
    }

    if (settingPassword && !nextUsername) {
      throw new HTTPException(400, {
        message: "A login username is required when setting a password",
      });
    }

    const nextLabel = input.label ?? existing.label;
    const nextCourierId =
      input.externalCourierId === undefined
        ? existing.externalCourierId
        : (normalizeOptional(input.externalCourierId) ?? null);
    const nextNotes =
      input.notes === undefined
        ? existing.notes
        : (normalizeOptional(input.notes) ?? null);

    const metadataChanged =
      nextLabel !== existing.label ||
      nextCourierId !== existing.externalCourierId ||
      nextNotes !== existing.notes ||
      nextUsername !== existing.loginUsername;

    if (!metadataChanged && !settingPassword) {
      return existing;
    }

    const credentialCiphertext = settingPassword
      ? encryptPassword(input.password ?? "")
      : undefined;
    const credentialUpdatedAt = settingPassword ? new Date() : undefined;

    try {
      return await prisma.$transaction(async (tx) => {
        const account = await tx.glovo_accounts.update({
          where: { id },
          data: {
            label: nextLabel,
            externalCourierId: nextCourierId,
            notes: nextNotes,
            loginUsername: nextUsername,
            ...(credentialCiphertext && credentialUpdatedAt
              ? { credentialCiphertext, credentialUpdatedAt }
              : {}),
          },
          select: glovoAccountPublicSelect,
        });

        if (metadataChanged) {
          await writeAudit(tx, {
            actorUserId,
            action: "glovo_account.updated",
            entityId: account.id,
            before: auditSnapshot(existing),
            after: auditSnapshot({
              ...account,
              credentialUpdatedAt: existing.credentialUpdatedAt,
            }),
          });
        }

        if (settingPassword) {
          await writeAudit(tx, {
            actorUserId,
            action: "glovo_account.credentials_updated",
            entityId: account.id,
            before: credentialAudit(existing, false),
            after: credentialAudit(account, true),
          });
        }

        return account;
      });
    } catch (error) {
      rethrowWriteError(error);
    }
  },

  updateStatus: async (id: string, input: GlovoAccountStatusInput) => {
    const actorUserId = await requireActorId();
    const existing = await findAccount(id);
    const status = input.status as GlovoAccountStatus;

    if (existing.status === status) {
      return existing;
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const account = await tx.glovo_accounts.update({
          where: { id },
          data: { status },
          select: glovoAccountPublicSelect,
        });

        await writeAudit(tx, {
          actorUserId,
          action:
            status === "active"
              ? "glovo_account.activated"
              : "glovo_account.deactivated",
          entityId: account.id,
          before: auditSnapshot(existing),
          after: auditSnapshot(account),
        });

        return account;
      });
    } catch (error) {
      rethrowWriteError(error);
    }
  },
};
