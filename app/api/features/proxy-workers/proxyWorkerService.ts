import { getPaginationQuery } from "@/app/api/lib/pagination";
import { getSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import { ProxyWorkerStatus } from "@/prisma/generated/enums";
import type {
  CreateProxyWorkerInput,
  ProxyWorker,
  ProxyWorkerListQuery,
  ProxyWorkerStatusInput,
  UpdateProxyWorkerInput,
} from "@/schema/proxyWorkerSchema";
import { HTTPException } from "hono/http-exception";

function toPublic(row: {
  id: string;
  displayName: string;
  phone: string | null;
  notes: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}): ProxyWorker {
  if (row.status !== "active" && row.status !== "inactive") {
    throw new HTTPException(500, { message: "Internal server error" });
  }

  return {
    id: row.id,
    displayName: row.displayName,
    phone: row.phone,
    notes: row.notes,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function requireAdminId(): Promise<string> {
  const session = await getSession();

  if (!session?.user?.id) {
    throw new HTTPException(401, { message: "Unauthorized" });
  }

  if (session.user.role !== "admin") {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  return session.user.id;
}

function auditBody(row: ProxyWorker): Prisma.InputJsonObject {
  return {
    id: row.id,
    displayName: row.displayName,
    status: row.status,
  };
}

export const proxyWorkerService = {
  list: async (query: ProxyWorkerListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where: Prisma.proxy_workersWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? { displayName: { contains: query.search, mode: "insensitive" } }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.proxy_workers.findMany({
        where,
        skip,
        take,
        orderBy: { displayName: "asc" },
      }),
      prisma.proxy_workers.count({ where }),
    ]);

    return { data: rows.map(toPublic), meta: { page, limit, total } };
  },

  create: async (input: CreateProxyWorkerInput) => {
    const actorUserId = await requireAdminId();
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.proxy_workers.create({
        data: {
          displayName: input.displayName.trim(),
          phone: input.phone ?? null,
          notes: input.notes ?? null,
          status: ProxyWorkerStatus.active,
        },
      });
      const pub = toPublic(row);
      await tx.audit_logs.create({
        data: {
          actorUserId,
          action: "proxy_worker.create",
          entityType: "proxy_workers",
          entityId: row.id,
          after: auditBody(pub),
        },
      });
      return pub;
    });
    return created;
  },

  update: async (id: string, input: UpdateProxyWorkerInput) => {
    const actorUserId = await requireAdminId();
    return prisma.$transaction(async (tx) => {
      const existing = await tx.proxy_workers.findUnique({ where: { id } });

      if (!existing) {
        throw new HTTPException(404, { message: "Proxy worker not found" });
      }

      const row = await tx.proxy_workers.update({
        where: { id },
        data: {
          ...(input.displayName !== undefined
            ? { displayName: input.displayName.trim() }
            : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
      });
      const before = toPublic(existing);
      const after = toPublic(row);
      await tx.audit_logs.create({
        data: {
          actorUserId,
          action: "proxy_worker.update",
          entityType: "proxy_workers",
          entityId: row.id,
          before: auditBody(before),
          after: auditBody(after),
        },
      });
      return after;
    });
  },

  setStatus: async (id: string, input: ProxyWorkerStatusInput) => {
    const actorUserId = await requireAdminId();
    return prisma.$transaction(async (tx) => {
      const existing = await tx.proxy_workers.findUnique({ where: { id } });

      if (!existing) {
        throw new HTTPException(404, { message: "Proxy worker not found" });
      }

      const row = await tx.proxy_workers.update({
        where: { id },
        data: { status: input.status },
      });
      const before = toPublic(existing);
      const after = toPublic(row);
      await tx.audit_logs.create({
        data: {
          actorUserId,
          action:
            input.status === "active"
              ? "proxy_worker.activate"
              : "proxy_worker.deactivate",
          entityType: "proxy_workers",
          entityId: row.id,
          before: auditBody(before),
          after: auditBody(after),
        },
      });
      return after;
    });
  },
};
