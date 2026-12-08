import { getPaginationQuery } from "@/app/api/lib/pagination";
import { requireAdminId } from "@/app/api/features/finance/access";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import type { FundListQuery, LedgerListQuery } from "@/schema/financeSchema";

export const fundService = {
  list: async (query: FundListQuery) => {
    await requireAdminId();
    const rows = await prisma.fund_accounts.findMany({
      where: query.glovoAccountId ? { glovoAccountId: query.glovoAccountId } : {},
      include: { glovoAccount: { select: { label: true } } },
      orderBy: [{ glovoAccountId: "asc" }, { kind: "asc" }],
    });

    return {
      data: rows.map((row) => ({
        id: row.id,
        glovoAccountId: row.glovoAccountId,
        glovoAccountLabel: row.glovoAccount.label,
        kind: row.kind,
        cachedBalanceCents: row.cachedBalanceCents,
        updatedAt: row.updatedAt.toISOString(),
      })),
    };
  },

  ledger: async (query: LedgerListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where: Prisma.ledger_entriesWhereInput = query.glovoAccountId
      ? { fundAccount: { glovoAccountId: query.glovoAccountId } }
      : {};

    const [rows, total] = await prisma.$transaction([
      prisma.ledger_entries.findMany({
        where,
        skip,
        take,
        orderBy: [{ postedAt: "desc" }, { id: "desc" }],
        include: {
          fundAccount: {
            select: { kind: true, glovoAccountId: true, glovoAccount: { select: { label: true } } },
          },
        },
      }),
      prisma.ledger_entries.count({ where }),
    ]);

    return {
      data: rows.map((row) => ({
        id: row.id,
        amountCents: row.amountCents,
        entryType: row.entryType,
        fundAccountId: row.fundAccountId,
        fundKind: row.fundAccount.kind,
        glovoAccountId: row.fundAccount.glovoAccountId,
        glovoAccountLabel: row.fundAccount.glovoAccount.label,
        workReportId: row.workReportId,
        reversesEntryId: row.reversesEntryId,
        idempotencyKey: row.idempotencyKey,
        memo: row.memo,
        postedAt: row.postedAt.toISOString(),
      })),
      meta: { page, limit, total },
    };
  },
};
