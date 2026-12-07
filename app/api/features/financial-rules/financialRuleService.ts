import { getPaginationQuery } from "@/app/api/lib/pagination";
import { rethrowFinance, requireAdminId, setActor, writeAudit } from "@/app/api/features/finance/access";
import { assertBasisPoints } from "@/lib/finance-money";
import { madridLocalToUtc } from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import type { CreateFinancialRuleInput, FinancialRuleListQuery } from "@/schema/financeSchema";
import { HTTPException } from "hono/http-exception";

const ruleSelect = {
  id: true,
  glovoAccountId: true,
  version: true,
  name: true,
  rentalShareBps: true,
  reserveShareBps: true,
  maintenanceShareBps: true,
  remainingShareBps: true,
  effectiveFrom: true,
  createdAt: true,
  glovoAccount: { select: { label: true } },
} as const;

function toPublic(row: {
  id: string;
  glovoAccountId: string;
  version: number;
  name: string;
  rentalShareBps: number;
  reserveShareBps: number;
  maintenanceShareBps: number;
  remainingShareBps: number;
  effectiveFrom: Date;
  createdAt: Date;
  glovoAccount: { label: string };
}) {
  return {
    id: row.id,
    glovoAccountId: row.glovoAccountId,
    glovoAccountLabel: row.glovoAccount.label,
    version: row.version,
    name: row.name,
    rentalShareBps: row.rentalShareBps,
    reserveShareBps: row.reserveShareBps,
    maintenanceShareBps: row.maintenanceShareBps,
    remainingShareBps: row.remainingShareBps,
    effectiveFrom: row.effectiveFrom.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export const financialRuleService = {
  list: async (query: FinancialRuleListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where = {
      ...(query.glovoAccountId ? { glovoAccountId: query.glovoAccountId } : {}),
      ...(query.search ? { name: { contains: query.search, mode: "insensitive" as const } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.financial_rules.findMany({
        where,
        select: ruleSelect,
        skip,
        take,
        orderBy: [{ glovoAccountId: "asc" }, { effectiveFrom: "desc" }],
      }),
      prisma.financial_rules.count({ where }),
    ]);

    return { data: rows.map(toPublic), meta: { page, limit, total } };
  },

  create: async (input: CreateFinancialRuleInput) => {
    const actorUserId = await requireAdminId();

    try {
      assertBasisPoints(input);
    } catch (error) {
      throw new HTTPException(400, {
        message: error instanceof Error ? error.message : "Invalid financial rule.",
      });
    }

    const account = await prisma.glovo_accounts.findUnique({
      where: { id: input.glovoAccountId },
      select: { id: true, status: true },
    });

    if (!account || account.status !== "active") {
      throw new HTTPException(404, { message: "Glovo account not found" });
    }

    try {
      const createdId = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const latest = await tx.financial_rules.aggregate({
          where: { glovoAccountId: input.glovoAccountId },
          _max: { version: true },
        });
        const created = await tx.financial_rules.create({
          data: {
            glovoAccountId: input.glovoAccountId,
            version: (latest._max.version ?? 0) + 1,
            name: input.name,
            rentalShareBps: input.rentalShareBps,
            reserveShareBps: input.reserveShareBps,
            maintenanceShareBps: input.maintenanceShareBps,
            remainingShareBps: input.remainingShareBps,
            effectiveFrom: madridLocalToUtc(input.effectiveFrom, "00:00"),
            createdByUserId: actorUserId,
          },
          select: { id: true, version: true },
        });
        await writeAudit(tx, {
          actorUserId,
          action: "financial_rule.create",
          entityType: "financial_rules",
          entityId: created.id,
          after: {
            id: created.id,
            glovoAccountId: input.glovoAccountId,
            version: created.version,
            name: input.name,
            rentalShareBps: input.rentalShareBps,
            reserveShareBps: input.reserveShareBps,
            maintenanceShareBps: input.maintenanceShareBps,
            remainingShareBps: input.remainingShareBps,
            effectiveFrom: input.effectiveFrom,
          },
        });
        return created.id;
      });
      const row = await prisma.financial_rules.findUniqueOrThrow({
        where: { id: createdId },
        select: ruleSelect,
      });
      return toPublic(row);
    } catch (error) {
      rethrowFinance(error);
    }
  },
};
