import { getPaginationQuery } from "@/app/api/lib/pagination";
import { rethrowFinance, requireAdminId, setActor, writeAudit, type Tx } from "@/app/api/features/finance/access";
import { proxyPayCents } from "@/lib/finance-money";
import { madridLocalToUtc } from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import { ProxyPaymentStatus, WorkReportStatus } from "@/prisma/generated/enums";
import type {
  CreateProxyPaymentInput,
  CreateProxyRateInput,
  ProxyPaymentListQuery,
  ProxyRateListQuery,
} from "@/schema/financeSchema";
import { HTTPException } from "hono/http-exception";

const paymentSelect = {
  id: true,
  proxyWorkerId: true,
  shiftAssignmentId: true,
  workReportId: true,
  hourlyRateCents: true,
  minutesWorked: true,
  amountCents: true,
  status: true,
  calculatedAt: true,
  paidAt: true,
  voidedAt: true,
  proxyWorker: { select: { displayName: true } },
  shiftAssignment: { select: { glovoAccountId: true, glovoAccount: { select: { label: true } }, startsAt: true } },
} as const;

function toPayment(row: {
  id: string;
  proxyWorkerId: string;
  shiftAssignmentId: string;
  workReportId: string;
  hourlyRateCents: number;
  minutesWorked: number;
  amountCents: number;
  status: string;
  calculatedAt: Date;
  paidAt: Date | null;
  voidedAt: Date | null;
  proxyWorker: { displayName: string };
  shiftAssignment: { glovoAccountId: string; startsAt: Date; glovoAccount: { label: string } };
}) {
  return {
    id: row.id,
    proxyWorkerId: row.proxyWorkerId,
    proxyDisplayName: row.proxyWorker.displayName,
    shiftAssignmentId: row.shiftAssignmentId,
    workReportId: row.workReportId,
    glovoAccountId: row.shiftAssignment.glovoAccountId,
    glovoAccountLabel: row.shiftAssignment.glovoAccount.label,
    shiftStartsAt: row.shiftAssignment.startsAt.toISOString(),
    hourlyRateCents: row.hourlyRateCents,
    minutesWorked: row.minutesWorked,
    amountCents: row.amountCents,
    status: row.status,
    calculatedAt: row.calculatedAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    voidedAt: row.voidedAt?.toISOString() ?? null,
  };
}

async function writeEvent(
  tx: Tx,
  input: {
    proxyPaymentId: string;
    status: ProxyPaymentStatus;
    hourlyRateCents: number;
    minutesWorked: number;
    amountCents: number;
    note: string;
    actorUserId: string;
  },
) {
  await tx.proxy_payment_events.create({
    data: {
      proxyPaymentId: input.proxyPaymentId,
      status: input.status,
      hourlyRateCents: input.hourlyRateCents,
      minutesWorked: input.minutesWorked,
      amountCents: input.amountCents,
      note: input.note,
      actorUserId: input.actorUserId,
    },
  });
}

export const proxyPaymentService = {
  listRates: async (query: ProxyRateListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where = query.proxyWorkerId ? { proxyWorkerId: query.proxyWorkerId } : {};
    const [rows, total] = await prisma.$transaction([
      prisma.proxy_worker_rates.findMany({
        where,
        skip,
        take,
        orderBy: { effectiveFrom: "desc" },
        include: { proxyWorker: { select: { displayName: true } } },
      }),
      prisma.proxy_worker_rates.count({ where }),
    ]);

    return {
      data: rows.map((row) => ({
        id: row.id,
        proxyWorkerId: row.proxyWorkerId,
        proxyDisplayName: row.proxyWorker.displayName,
        hourlyRateCents: row.hourlyRateCents,
        effectiveFrom: row.effectiveFrom.toISOString(),
        createdAt: row.createdAt.toISOString(),
      })),
      meta: { page, limit, total },
    };
  },

  createRate: async (input: CreateProxyRateInput) => {
    const actorUserId = await requireAdminId();
    const worker = await prisma.proxy_workers.findUnique({
      where: { id: input.proxyWorkerId },
      select: { id: true },
    });

    if (!worker) {
      throw new HTTPException(404, { message: "Proxy worker not found" });
    }

    try {
      const created = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const row = await tx.proxy_worker_rates.create({
          data: {
            proxyWorkerId: input.proxyWorkerId,
            hourlyRateCents: input.hourlyRateCents,
            effectiveFrom: madridLocalToUtc(input.effectiveFrom, "00:00"),
            createdByUserId: actorUserId,
          },
          include: { proxyWorker: { select: { displayName: true } } },
        });
        await writeAudit(tx, {
          actorUserId,
          action: "proxy_rate.create",
          entityType: "proxy_worker_rates",
          entityId: row.id,
          after: {
            proxyWorkerId: input.proxyWorkerId,
            hourlyRateCents: input.hourlyRateCents,
            effectiveFrom: input.effectiveFrom,
          },
        });
        return row;
      });

      return {
        id: created.id,
        proxyWorkerId: created.proxyWorkerId,
        proxyDisplayName: created.proxyWorker.displayName,
        hourlyRateCents: created.hourlyRateCents,
        effectiveFrom: created.effectiveFrom.toISOString(),
        createdAt: created.createdAt.toISOString(),
      };
    } catch (error) {
      rethrowFinance(error);
    }
  },

  list: async (query: ProxyPaymentListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where = {
      ...(query.proxyWorkerId ? { proxyWorkerId: query.proxyWorkerId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.glovoAccountId ? { shiftAssignment: { glovoAccountId: query.glovoAccountId } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.proxy_payments.findMany({
        where,
        select: paymentSelect,
        skip,
        take,
        orderBy: [{ calculatedAt: "desc" }, { id: "desc" }],
      }),
      prisma.proxy_payments.count({ where }),
    ]);

    return { data: rows.map(toPayment), meta: { page, limit, total } };
  },

  outstanding: async () => {
    await requireAdminId();
    const rows = await prisma.proxy_payments.groupBy({
      by: ["proxyWorkerId"],
      where: { status: ProxyPaymentStatus.pending },
      _sum: { amountCents: true },
      _count: { _all: true },
    });
    const workers = await prisma.proxy_workers.findMany({
      where: { id: { in: rows.map((row) => row.proxyWorkerId) } },
      select: { id: true, displayName: true },
    });
    const names = new Map(workers.map((worker) => [worker.id, worker.displayName]));
    const byWorker = rows.map((row) => ({
      proxyWorkerId: row.proxyWorkerId,
      proxyDisplayName: names.get(row.proxyWorkerId) ?? "",
      count: row._count._all,
      amountCents: row._sum.amountCents ?? 0,
    }));

    return {
      count: byWorker.reduce((sum, row) => sum + row.count, 0),
      amountCents: byWorker.reduce((sum, row) => sum + row.amountCents, 0),
      byWorker,
    };
  },

  create: async (input: CreateProxyPaymentInput) => {
    const actorUserId = await requireAdminId();

    try {
      const createdId = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const report = await tx.work_reports.findUnique({
          where: { id: input.workReportId },
          include: {
            shiftAssignment: { include: { shift: { select: { startsAt: true } } } },
            proxyPayment: { select: { id: true } },
          },
        });

        if (!report) {
          throw new HTTPException(404, { message: "Work report not found" });
        }

        if (report.status !== WorkReportStatus.accepted) {
          throw new HTTPException(409, { message: "Only an accepted proxy report can be paid." });
        }

        if (!report.shiftAssignment.proxyWorkerId || report.shiftAssignment.memberProfileId) {
          throw new HTTPException(409, { message: "This report is not for a proxy worker." });
        }

        if (report.proxyPayment) {
          throw new HTTPException(409, { message: "This work report already has a proxy payment." });
        }

        const rate = await tx.proxy_worker_rates.findFirst({
          where: {
            proxyWorkerId: report.shiftAssignment.proxyWorkerId,
            effectiveFrom: { lte: report.shiftAssignment.shift.startsAt },
          },
          orderBy: { effectiveFrom: "desc" },
        });

        if (!rate) {
          throw new HTTPException(409, { message: "No hourly rate applies on the shift date." });
        }

        const amountCents = proxyPayCents(rate.hourlyRateCents, report.minutesWorked);
        const created = await tx.proxy_payments.create({
          data: {
            proxyWorkerId: report.shiftAssignment.proxyWorkerId,
            shiftAssignmentId: report.shiftAssignmentId,
            workReportId: report.id,
            hourlyRateCents: rate.hourlyRateCents,
            minutesWorked: report.minutesWorked,
            amountCents,
          },
          select: { id: true },
        });
        await writeEvent(tx, {
          proxyPaymentId: created.id,
          status: ProxyPaymentStatus.pending,
          hourlyRateCents: rate.hourlyRateCents,
          minutesWorked: report.minutesWorked,
          amountCents,
          note: "calculated",
          actorUserId,
        });
        await writeAudit(tx, {
          actorUserId,
          action: "proxy_payment.create",
          entityType: "proxy_payments",
          entityId: created.id,
          after: {
            workReportId: report.id,
            hourlyRateCents: rate.hourlyRateCents,
            minutesWorked: report.minutesWorked,
            amountCents,
          },
        });
        return created.id;
      });
      const row = await prisma.proxy_payments.findUniqueOrThrow({ where: { id: createdId }, select: paymentSelect });
      return toPayment(row);
    } catch (error) {
      rethrowFinance(error);
    }
  },

  pay: async (id: string) => {
    const actorUserId = await requireAdminId();

    try {
      await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const current = await tx.proxy_payments.findUnique({ where: { id } });

        if (!current) {
          throw new HTTPException(404, { message: "Proxy payment not found" });
        }

        if (current.status !== ProxyPaymentStatus.pending) {
          throw new HTTPException(409, { message: "Only a pending proxy payment can be marked paid." });
        }

        const paidAt = new Date();
        const updated = await tx.proxy_payments.updateMany({
          where: { id, status: ProxyPaymentStatus.pending },
          data: { status: ProxyPaymentStatus.paid, paidAt },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "Only a pending proxy payment can be marked paid." });
        }

        await writeEvent(tx, {
          proxyPaymentId: id,
          status: ProxyPaymentStatus.paid,
          hourlyRateCents: current.hourlyRateCents,
          minutesWorked: current.minutesWorked,
          amountCents: current.amountCents,
          note: "paid",
          actorUserId,
        });
        await writeAudit(tx, {
          actorUserId,
          action: "proxy_payment.pay",
          entityType: "proxy_payments",
          entityId: id,
          after: { status: "paid", paidAt: paidAt.toISOString() },
        });
      });
      const row = await prisma.proxy_payments.findUniqueOrThrow({ where: { id }, select: paymentSelect });
      return toPayment(row);
    } catch (error) {
      rethrowFinance(error);
    }
  },

  void: async (id: string) => {
    const actorUserId = await requireAdminId();

    try {
      await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const current = await tx.proxy_payments.findUnique({
          where: { id },
          include: { expense: { select: { id: true } } },
        });

        if (!current) {
          throw new HTTPException(404, { message: "Proxy payment not found" });
        }

        if (current.status === ProxyPaymentStatus.voided) {
          throw new HTTPException(409, { message: "This proxy payment is already voided." });
        }

        if (current.expense) {
          throw new HTTPException(409, { message: "Reverse the linked expense before voiding this payment." });
        }

        const voidedAt = new Date();
        const updated = await tx.proxy_payments.updateMany({
          where: { id, status: { in: [ProxyPaymentStatus.pending, ProxyPaymentStatus.paid] } },
          data: { status: ProxyPaymentStatus.voided, voidedAt },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "This proxy payment cannot be voided." });
        }

        await writeEvent(tx, {
          proxyPaymentId: id,
          status: ProxyPaymentStatus.voided,
          hourlyRateCents: current.hourlyRateCents,
          minutesWorked: current.minutesWorked,
          amountCents: current.amountCents,
          note: "voided",
          actorUserId,
        });
        await writeAudit(tx, {
          actorUserId,
          action: "proxy_payment.void",
          entityType: "proxy_payments",
          entityId: id,
          after: { status: "voided", voidedAt: voidedAt.toISOString() },
        });
      });
      const row = await prisma.proxy_payments.findUniqueOrThrow({ where: { id }, select: paymentSelect });
      return toPayment(row);
    } catch (error) {
      rethrowFinance(error);
    }
  },

  events: async (id: string) => {
    await requireAdminId();
    const payment = await prisma.proxy_payments.findUnique({ where: { id }, select: { id: true } });

    if (!payment) {
      throw new HTTPException(404, { message: "Proxy payment not found" });
    }

    const rows = await prisma.proxy_payment_events.findMany({
      where: { proxyPaymentId: id },
      orderBy: { createdAt: "asc" },
    });

    return {
      data: rows.map((row) => ({
        id: row.id,
        status: row.status,
        hourlyRateCents: row.hourlyRateCents,
        minutesWorked: row.minutesWorked,
        amountCents: row.amountCents,
        note: row.note,
        actorUserId: row.actorUserId,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  },
};
