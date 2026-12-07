import { getPaginationQuery } from "@/app/api/lib/pagination";
import { rethrowFinance, requireAdminId, setActor, writeAudit } from "@/app/api/features/finance/access";
import { reverseEntry } from "@/app/api/features/finance/posting";
import { addCalendarDays, madridLocalToUtc } from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import { LedgerEntryType } from "@/prisma/generated/enums";
import type { CreateExpenseInput, ExpenseListQuery } from "@/schema/financeSchema";
import { HTTPException } from "hono/http-exception";

const expenseSelect = {
  id: true,
  glovoAccountId: true,
  category: true,
  description: true,
  amountCents: true,
  incurredAt: true,
  fundAccountId: true,
  proxyPaymentId: true,
  createdAt: true,
  glovoAccount: { select: { label: true } },
  fundAccount: { select: { kind: true } },
} as const;

function toPublic(row: {
  id: string;
  glovoAccountId: string | null;
  category: string;
  description: string;
  amountCents: number;
  incurredAt: Date;
  fundAccountId: string | null;
  proxyPaymentId: string | null;
  createdAt: Date;
  glovoAccount: { label: string } | null;
  fundAccount: { kind: string } | null;
}) {
  return {
    id: row.id,
    glovoAccountId: row.glovoAccountId,
    glovoAccountLabel: row.glovoAccount?.label ?? null,
    category: row.category,
    description: row.description,
    amountCents: row.amountCents,
    incurredAt: row.incurredAt.toISOString(),
    fundAccountId: row.fundAccountId,
    fundKind: row.fundAccount?.kind ?? null,
    proxyPaymentId: row.proxyPaymentId,
    createdAt: row.createdAt.toISOString(),
  };
}

export const expenseService = {
  list: async (query: ExpenseListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where = {
      ...(query.glovoAccountId ? { glovoAccountId: query.glovoAccountId } : {}),
      ...(query.from || query.to
        ? {
            incurredAt: {
              ...(query.from ? { gte: madridLocalToUtc(query.from, "00:00") } : {}),
              ...(query.to ? { lt: madridLocalToUtc(addCalendarDays(query.to, 1), "00:00") } : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.expenses.findMany({
        where,
        select: expenseSelect,
        skip,
        take,
        orderBy: [{ incurredAt: "desc" }, { id: "desc" }],
      }),
      prisma.expenses.count({ where }),
    ]);

    return { data: rows.map(toPublic), meta: { page, limit, total } };
  },

  create: async (input: CreateExpenseInput) => {
    const actorUserId = await requireAdminId();
    const account = await prisma.glovo_accounts.findUnique({
      where: { id: input.glovoAccountId },
      select: { id: true },
    });

    if (!account) {
      throw new HTTPException(404, { message: "Glovo account not found" });
    }

    if (input.fundAccountId) {
      const fund = await prisma.fund_accounts.findUnique({
        where: { id: input.fundAccountId },
        select: { glovoAccountId: true },
      });

      if (!fund || fund.glovoAccountId !== input.glovoAccountId) {
        throw new HTTPException(409, { message: "The fund must belong to the same Glovo account." });
      }
    }

    try {
      const createdId = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const created = await tx.expenses.create({
          data: {
            glovoAccountId: input.glovoAccountId,
            category: input.category,
            description: input.description,
            amountCents: input.amountCents,
            incurredAt: madridLocalToUtc(input.incurredOn, "00:00"),
            fundAccountId: input.fundAccountId ?? null,
            proxyPaymentId: input.proxyPaymentId ?? null,
            createdByUserId: actorUserId,
          },
          select: { id: true },
        });

        if (input.fundAccountId) {
          await tx.ledger_entries.create({
            data: {
              fundAccountId: input.fundAccountId,
              expenseId: created.id,
              amountCents: -input.amountCents,
              entryType: LedgerEntryType.expense_debit,
              idempotencyKey: `expense:${created.id}`,
              memo: input.category,
            },
          });
        }

        await writeAudit(tx, {
          actorUserId,
          action: "expense.create",
          entityType: "expenses",
          entityId: created.id,
          after: {
            glovoAccountId: input.glovoAccountId,
            category: input.category,
            amountCents: input.amountCents,
            fundAccountId: input.fundAccountId ?? null,
          },
        });
        return created.id;
      });
      const row = await prisma.expenses.findUniqueOrThrow({ where: { id: createdId }, select: expenseSelect });
      return toPublic(row);
    } catch (error) {
      rethrowFinance(error);
    }
  },

  reverse: async (id: string) => {
    const actorUserId = await requireAdminId();

    try {
      await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const expense = await tx.expenses.findUnique({ where: { id }, select: { id: true, amountCents: true } });

        if (!expense) {
          throw new HTTPException(404, { message: "Expense not found" });
        }

        const debit = await tx.ledger_entries.findFirst({
          where: { expenseId: id, entryType: LedgerEntryType.expense_debit },
          select: { id: true, reversals: { select: { id: true } } },
        });

        if (!debit) {
          throw new HTTPException(409, { message: "This expense did not change a fund balance." });
        }

        if (debit.reversals.length > 0) {
          throw new HTTPException(409, { message: "This expense was already reversed." });
        }

        await reverseEntry(tx, debit.id);
        await writeAudit(tx, {
          actorUserId,
          action: "expense.reverse",
          entityType: "expenses",
          entityId: id,
          after: { reversedEntryId: debit.id, amountCents: expense.amountCents },
        });
      });
      const row = await prisma.expenses.findUniqueOrThrow({ where: { id }, select: expenseSelect });
      return toPublic(row);
    } catch (error) {
      rethrowFinance(error);
    }
  },
};
