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
    const filters: Prisma.ledger_entriesWhereInput[] = [];

    if (query.walletId) {
      filters.push({ walletId: query.walletId });
    }

    if (query.glovoAccountId) {
      filters.push({ fundAccount: { glovoAccountId: query.glovoAccountId } });
    }

    if (query.financialPeriodId) {
      filters.push({
        OR: [
          { workReport: { financialPeriodId: query.financialPeriodId } },
          { distributionAllocation: { financialPeriodId: query.financialPeriodId } },
        ],
      });
    }

    const where: Prisma.ledger_entriesWhereInput = filters.length > 0 ? { AND: filters } : {};
    const [rows, total] = await prisma.$transaction([
      prisma.ledger_entries.findMany({
        where,
        skip,
        take,
        orderBy: [{ postedAt: "desc" }, { id: "desc" }],
        include: {
          fundAccount: { select: { kind: true, glovoAccountId: true, glovoAccount: { select: { label: true } } } },
          wallet: { select: { memberProfile: { select: { user: { select: { name: true } } } } } },
        },
      }),
      prisma.ledger_entries.count({ where }),
    ]);

    return {
      data: rows.map((row) => ({
        id: row.id,
        amountCents: row.amountCents,
        entryType: row.entryType,
        walletId: row.walletId,
        memberName: row.wallet?.memberProfile.user.name ?? null,
        fundAccountId: row.fundAccountId,
        fundKind: row.fundAccount?.kind ?? null,
        glovoAccountId: row.fundAccount?.glovoAccountId ?? null,
        glovoAccountLabel: row.fundAccount?.glovoAccount.label ?? null,
        workReportId: row.workReportId,
        distributionAllocationId: row.distributionAllocationId,
        paymentSettlementId: row.paymentSettlementId,
        expenseId: row.expenseId,
        reversesEntryId: row.reversesEntryId,
        idempotencyKey: row.idempotencyKey,
        memo: row.memo,
        postedAt: row.postedAt.toISOString(),
      })),
      meta: { page, limit, total },
    };
  },
};
