import {
  requireAdminId,
  writeAudit,
} from "@/app/api/features/finance/access";
import { getPaginationQuery } from "@/app/api/lib/pagination";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import {
  MemberStatus,
  ProxyWorkerStatus,
} from "@/prisma/generated/enums";
import type {
  ChangePeopleRoleInput,
  PeopleListQuery,
  PeoplePerson,
  PeopleRole,
} from "@/schema/peopleSchema";
import { PEOPLE_ROLES } from "@/schema/peopleSchema";
import { HTTPException } from "hono/http-exception";

type RawPeopleRow = {
  id: string;
  user_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  account_status: string;
  created_at: Date;
  member_profile_id: string | null;
  proxy_worker_id: string | null;
  linked: boolean;
  member_status: string | null;
  proxy_status: string | null;
};

function isPeopleRole(value: string): value is PeopleRole {
  return (PEOPLE_ROLES as readonly string[]).includes(value);
}

function normalizeRole(value: string | null | undefined): PeopleRole {
  if (value && isPeopleRole(value)) {
    return value;
  }

  return "user";
}

function toPerson(row: RawPeopleRow): PeoplePerson {
  const role = normalizeRole(row.role);
  const accountStatus =
    row.account_status === "banned" ? "banned" : "active";
  const memberStatus =
    row.member_status === "active" || row.member_status === "inactive"
      ? row.member_status
      : null;
  const proxyStatus =
    row.proxy_status === "active" || row.proxy_status === "inactive"
      ? row.proxy_status
      : null;

  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role,
    accountStatus,
    createdAt: row.created_at.toISOString(),
    memberProfileId: row.member_profile_id,
    proxyWorkerId: row.proxy_worker_id,
    linked: row.linked,
    memberStatus,
    proxyStatus,
  };
}

function buildListFilters(query: PeopleListQuery): {
  userWhere: Prisma.Sql;
  orphanWhere: Prisma.Sql;
  includeOrphans: boolean;
} {
  const userParts: Prisma.Sql[] = [Prisma.sql`TRUE`];
  const orphanParts: Prisma.Sql[] = [Prisma.sql`pw."userId" IS NULL`];

  const term = query.search?.trim();
  if (term) {
    const pattern = `%${term}%`;
    userParts.push(Prisma.sql`(
      u.name ILIKE ${pattern}
      OR u.email ILIKE ${pattern}
    )`);
    orphanParts.push(Prisma.sql`pw."displayName" ILIKE ${pattern}`);
  }

  if (query.role) {
    if (query.role === "user") {
      userParts.push(Prisma.sql`(u.role IS NULL OR u.role = 'user')`);
    } else {
      userParts.push(Prisma.sql`u.role = ${query.role}`);
    }
  }

  if (query.status === "banned") {
    userParts.push(Prisma.sql`u.banned = TRUE`);
    orphanParts.push(Prisma.sql`FALSE`);
  } else if (query.status === "active") {
    userParts.push(Prisma.sql`(u.banned IS NULL OR u.banned = FALSE)`);
    orphanParts.push(Prisma.sql`pw.status = 'active'::"ProxyWorkerStatus"`);
  }

  const includeOrphans =
    (!query.role || query.role === "proxy_worker") &&
    query.status !== "banned";

  return {
    userWhere: Prisma.join(userParts, " AND "),
    orphanWhere: Prisma.join(orphanParts, " AND "),
    includeOrphans,
  };
}

async function deactivateMemberProfile(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  await tx.member_profiles.updateMany({
    where: { userId, status: MemberStatus.active },
    data: { status: MemberStatus.inactive },
  });
}

async function deactivateProxyWorker(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  await tx.proxy_workers.updateMany({
    where: { userId, status: ProxyWorkerStatus.active },
    data: { status: ProxyWorkerStatus.inactive },
  });
}

async function ensureMemberProfile(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const existing = await tx.member_profiles.findUnique({
    where: { userId },
  });

  if (existing) {
    if (existing.status !== MemberStatus.active) {
      await tx.member_profiles.update({
        where: { id: existing.id },
        data: { status: MemberStatus.active },
      });
    }
    return existing.id;
  }

  const created = await tx.member_profiles.create({
    data: {
      userId,
      status: MemberStatus.active,
    },
  });
  return created.id;
}

async function ensureProxyWorker(
  tx: Prisma.TransactionClient,
  userId: string,
  displayName: string,
) {
  const existing = await tx.proxy_workers.findUnique({
    where: { userId },
  });

  if (existing) {
    await tx.proxy_workers.update({
      where: { id: existing.id },
      data: {
        status: ProxyWorkerStatus.active,
        displayName: existing.displayName.trim().length
          ? existing.displayName
          : displayName,
        userId,
      },
    });
    return existing.id;
  }

  const created = await tx.proxy_workers.create({
    data: {
      displayName,
      userId,
      status: ProxyWorkerStatus.active,
    },
  });
  return created.id;
}

export const peopleService = {
  list: async (query: PeopleListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const { userWhere, orphanWhere, includeOrphans } = buildListFilters(query);

    const unionSql = includeOrphans
      ? Prisma.sql`
          SELECT
            u.id AS id,
            u.id AS user_id,
            u.name AS name,
            u.email AS email,
            COALESCE(m.phone, p.phone) AS phone,
            COALESCE(u.role, 'user') AS role,
            CASE WHEN u.banned = TRUE THEN 'banned' ELSE 'active' END AS account_status,
            u."createdAt" AS created_at,
            m.id AS member_profile_id,
            p.id AS proxy_worker_id,
            TRUE AS linked,
            m.status::text AS member_status,
            p.status::text AS proxy_status
          FROM users u
          LEFT JOIN member_profiles m ON m."userId" = u.id
          LEFT JOIN proxy_workers p ON p."userId" = u.id
          WHERE ${userWhere}

          UNION ALL

          SELECT
            pw.id AS id,
            NULL::text AS user_id,
            pw."displayName" AS name,
            NULL::text AS email,
            pw.phone AS phone,
            'proxy_worker' AS role,
            'active' AS account_status,
            pw."createdAt" AS created_at,
            NULL::text AS member_profile_id,
            pw.id AS proxy_worker_id,
            FALSE AS linked,
            NULL::text AS member_status,
            pw.status::text AS proxy_status
          FROM proxy_workers pw
          WHERE ${orphanWhere}
        `
      : Prisma.sql`
          SELECT
            u.id AS id,
            u.id AS user_id,
            u.name AS name,
            u.email AS email,
            COALESCE(m.phone, p.phone) AS phone,
            COALESCE(u.role, 'user') AS role,
            CASE WHEN u.banned = TRUE THEN 'banned' ELSE 'active' END AS account_status,
            u."createdAt" AS created_at,
            m.id AS member_profile_id,
            p.id AS proxy_worker_id,
            TRUE AS linked,
            m.status::text AS member_status,
            p.status::text AS proxy_status
          FROM users u
          LEFT JOIN member_profiles m ON m."userId" = u.id
          LEFT JOIN proxy_workers p ON p."userId" = u.id
          WHERE ${userWhere}
        `;

    const [rows, countRows] = await prisma.$transaction([
      prisma.$queryRaw<RawPeopleRow[]>`
        SELECT * FROM (${unionSql}) AS people
        ORDER BY created_at DESC
        LIMIT ${take} OFFSET ${skip}
      `,
      prisma.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total FROM (${unionSql}) AS people
      `,
    ]);

    return {
      data: rows.map(toPerson),
      meta: {
        page,
        limit,
        total: countRows[0]?.total ?? 0,
      },
    };
  },

  changeRole: async (userId: string, input: ChangePeopleRoleInput) => {
    const actorUserId = await requireAdminId();
    const nextRole = input.role as PeopleRole;

    if (userId === actorUserId) {
      throw new HTTPException(400, {
        message: "You cannot change your own role",
      });
    }

    const target = await prisma.users.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        banned: true,
        memberProfile: { select: { id: true, status: true } },
        proxyWorkerLink: { select: { id: true, status: true } },
      },
    });

    if (!target) {
      throw new HTTPException(404, { message: "User not found" });
    }

    const currentRole = normalizeRole(target.role);

    if (currentRole === nextRole) {
      const existing = await prisma.users.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          banned: true,
          createdAt: true,
          memberProfile: {
            select: { id: true, phone: true, status: true },
          },
          proxyWorkerLink: {
            select: { id: true, phone: true, status: true },
          },
        },
      });

      if (!existing) {
        throw new HTTPException(404, { message: "User not found" });
      }

      return {
        id: existing.id,
        userId: existing.id,
        name: existing.name,
        email: existing.email,
        phone:
          existing.memberProfile?.phone ??
          existing.proxyWorkerLink?.phone ??
          null,
        role: currentRole,
        accountStatus: existing.banned ? "banned" : "active",
        createdAt: existing.createdAt.toISOString(),
        memberProfileId: existing.memberProfile?.id ?? null,
        proxyWorkerId: existing.proxyWorkerLink?.id ?? null,
        linked: true,
        memberStatus: existing.memberProfile?.status ?? null,
        proxyStatus: existing.proxyWorkerLink?.status ?? null,
      } satisfies PeoplePerson;
    }

    if (currentRole === "admin" && nextRole !== "admin") {
      const adminCount = await prisma.users.count({
        where: {
          role: "admin",
          OR: [{ banned: false }, { banned: null }],
        },
      });

      if (adminCount <= 1) {
        throw new HTTPException(400, {
          message: "Cannot demote the last active admin",
        });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.users.update({
        where: { id: userId },
        data: { role: nextRole },
      });

      if (nextRole === "member") {
        await ensureMemberProfile(tx, userId);
        await deactivateProxyWorker(tx, userId);
      } else if (nextRole === "proxy_worker") {
        await ensureProxyWorker(tx, userId, target.name);
        await deactivateMemberProfile(tx, userId);
      } else {
        await deactivateMemberProfile(tx, userId);
        await deactivateProxyWorker(tx, userId);
      }

      const row = await tx.users.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          banned: true,
          createdAt: true,
          memberProfile: {
            select: { id: true, phone: true, status: true },
          },
          proxyWorkerLink: {
            select: { id: true, phone: true, status: true },
          },
        },
      });

      if (!row) {
        throw new HTTPException(404, { message: "User not found" });
      }

      const person: PeoplePerson = {
        id: row.id,
        userId: row.id,
        name: row.name,
        email: row.email,
        phone: row.memberProfile?.phone ?? row.proxyWorkerLink?.phone ?? null,
        role: normalizeRole(row.role),
        accountStatus: row.banned ? "banned" : "active",
        createdAt: row.createdAt.toISOString(),
        memberProfileId: row.memberProfile?.id ?? null,
        proxyWorkerId: row.proxyWorkerLink?.id ?? null,
        linked: true,
        memberStatus: row.memberProfile?.status ?? null,
        proxyStatus: row.proxyWorkerLink?.status ?? null,
      };

      await writeAudit(tx, {
        actorUserId,
        action: "people.role_change",
        entityType: "users",
        entityId: userId,
        before: {
          role: currentRole,
          memberProfileId: target.memberProfile?.id ?? null,
          proxyWorkerId: target.proxyWorkerLink?.id ?? null,
        },
        after: {
          role: person.role,
          memberProfileId: person.memberProfileId,
          proxyWorkerId: person.proxyWorkerId,
        },
      });

      return person;
    });

    return updated;
  },
};
