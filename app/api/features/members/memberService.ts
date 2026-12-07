import { requireAdminId, writeAudit } from "@/app/api/features/finance/access";
import { getPaginationQuery } from "@/app/api/lib/pagination";
import { auth, getSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import type { MemberStatus } from "@/prisma/generated/enums";
import type { PaginationQuery } from "@/schema/paginationSchema";
import type {
  CreateMemberInput,
  MemberStatusInput,
  UpdateMemberInput,
} from "@/schema/memberSchema";
import { APIError } from "better-auth";
import { HTTPException } from "hono/http-exception";
import { headers } from "next/headers";

const memberPublicSelect = {
  id: true,
  userId: true,
  phone: true,
  status: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      name: true,
      email: true,
    },
  },
} as const;

type MemberRow = Prisma.member_profilesGetPayload<{
  select: typeof memberPublicSelect;
}>;

type PublicMember = {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  status: MemberStatus;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type CreateUserBody = NonNullable<
  Parameters<typeof auth.api.createUser>[0]
>["body"];

function toPublic(row: MemberRow): PublicMember {
  return {
    id: row.id,
    userId: row.userId,
    name: row.user.name,
    email: row.user.email,
    phone: row.phone,
    status: row.status,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function memberAudit(member: PublicMember): Prisma.InputJsonObject {
  return {
    id: member.id,
    userId: member.userId,
    name: member.name,
    status: member.status,
    phone: member.phone,
    notes: member.notes,
  };
}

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

function listWhere(search: string | undefined): Prisma.member_profilesWhereInput {
  const term = search?.trim();

  if (!term) {
    return {};
  }

  return {
    OR: [
      { phone: { contains: term, mode: "insensitive" } },
      { user: { name: { contains: term, mode: "insensitive" } } },
      { user: { email: { contains: term, mode: "insensitive" } } },
    ],
  };
}

async function findMember(id: string): Promise<PublicMember> {
  const row = await prisma.member_profiles.findUnique({
    where: { id },
    select: memberPublicSelect,
  });

  if (!row) {
    throw new HTTPException(404, { message: "Member not found" });
  }

  return toPublic(row);
}

function authErrorMessage(error: APIError): string {
  const bodyMessage = error.body?.message;
  return typeof bodyMessage === "string" && bodyMessage.length > 0
    ? bodyMessage
    : error.message;
}

function mapAuthError(error: APIError): never {
  const message = authErrorMessage(error);
  const code = error.body?.code;

  if (
    code === "USER_ALREADY_EXISTS" ||
    code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ||
    message.toLowerCase().includes("already exists")
  ) {
    throw new HTTPException(409, {
      message: "A user with this email already exists",
    });
  }

  if (error.statusCode === 400) {
    throw new HTTPException(400, { message });
  }

  if (error.statusCode === 401) {
    throw new HTTPException(401, { message: "Unauthorized" });
  }

  if (error.statusCode === 403) {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  throw error;
}

function mapWriteError(error: unknown): never {
  if (error instanceof HTTPException) {
    throw error;
  }

  if (error instanceof APIError) {
    mapAuthError(error);
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    throw new HTTPException(409, {
      message: "This user already has a member profile",
    });
  }

  throw error;
}

async function removeCreatedUser(userId: string): Promise<void> {
  try {
    await auth.api.removeUser({
      body: { userId },
      headers: await headers(),
    });
  } catch (error) {
    if (error instanceof APIError) {
      throw new HTTPException(500, {
        message:
          "Member profile was not created and the login could not be removed",
      });
    }

    throw error;
  }
}

export const memberService = {
  getMembers: async (query: PaginationQuery) => {
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where = listWhere(query.search);

    const [rows, total] = await prisma.$transaction([
      prisma.member_profiles.findMany({
        where,
        select: memberPublicSelect,
        skip,
        take,
        orderBy: { createdAt: "desc" },
      }),
      prisma.member_profiles.count({ where }),
    ]);

    return {
      data: rows.map(toPublic),
      meta: {
        page,
        limit,
        total,
      },
    };
  },

  getMember: async (id: string) => {
    return findMember(id);
  },

  getCurrentMember: async () => {
    const session = await getSession();

    if (!session?.user?.id) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }

    const row = await prisma.member_profiles.findUnique({
      where: { userId: session.user.id },
      select: memberPublicSelect,
    });

    if (!row) {
      throw new HTTPException(404, { message: "Member profile not found" });
    }

    return toPublic(row);
  },

  createMember: async (input: CreateMemberInput) => {
    const actorUserId = await requireAdminId();
    let createdUserId: string | undefined;

    try {
      const created = await auth.api.createUser({
        body: {
          name: input.name,
          email: input.email,
          password: input.password,
          // The admin plugin types role as "user" | "admin" when no custom
          // roles are configured. Runtime still stores any string role.
          role: "member" as unknown as CreateUserBody["role"],
        },
        headers: await headers(),
      });

      createdUserId = created.user.id;

      if (created.user.role !== "member") {
        throw new HTTPException(500, {
          message: "Member role was not assigned",
        });
      }

      return await prisma.$transaction(async (tx) => {
        const row = await tx.member_profiles.create({
          data: {
            userId: created.user.id,
            phone: normalizeOptional(input.phone) ?? null,
            notes: normalizeOptional(input.notes) ?? null,
            status: "active",
          },
          select: memberPublicSelect,
        });
        const member = toPublic(row);

        await writeAudit(tx, {
          actorUserId,
          action: "member.create",
          entityType: "member_profiles",
          entityId: member.id,
          after: memberAudit(member),
        });

        return member;
      });
    } catch (error) {
      if (createdUserId) {
        await removeCreatedUser(createdUserId);
      }

      mapWriteError(error);
    }
  },

  updateMember: async (id: string, input: UpdateMemberInput) => {
    const actorUserId = await requireAdminId();
    const existing = await findMember(id);
    const nextName = input.name === undefined ? existing.name : input.name.trim();
    const nextPhone =
      input.phone === undefined
        ? existing.phone
        : (normalizeOptional(input.phone) ?? null);
    const nextNotes =
      input.notes === undefined
        ? existing.notes
        : (normalizeOptional(input.notes) ?? null);

    if (
      nextName === existing.name &&
      nextPhone === existing.phone &&
      nextNotes === existing.notes
    ) {
      return existing;
    }

    if (nextName.length === 0) {
      throw new HTTPException(400, { message: "Name is required" });
    }

    try {
      return await prisma.$transaction(async (tx) => {
        if (nextName !== existing.name) {
          await tx.users.update({
            where: { id: existing.userId },
            data: { name: nextName },
          });
        }

        const row = await tx.member_profiles.update({
          where: { id },
          data: {
            phone: nextPhone,
            notes: nextNotes,
          },
          select: memberPublicSelect,
        });
        const member = toPublic(row);

        await writeAudit(tx, {
          actorUserId,
          action: "member.update",
          entityType: "member_profiles",
          entityId: member.id,
          before: memberAudit(existing),
          after: memberAudit(member),
        });

        return member;
      });
    } catch (error) {
      mapWriteError(error);
    }
  },

  updateStatus: async (id: string, input: MemberStatusInput) => {
    const actorUserId = await requireAdminId();
    const existing = await findMember(id);
    const status = input.status as MemberStatus;

    if (existing.status === status) {
      return existing;
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const row = await tx.member_profiles.update({
          where: { id },
          data: { status },
          select: memberPublicSelect,
        });
        const member = toPublic(row);

        await writeAudit(tx, {
          actorUserId,
          action: status === "active" ? "member.activate" : "member.deactivate",
          entityType: "member_profiles",
          entityId: member.id,
          before: memberAudit(existing),
          after: memberAudit(member),
        });

        return member;
      });
    } catch (error) {
      mapWriteError(error);
    }
  },
};
