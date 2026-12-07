import { getPaginationQuery } from "@/app/api/lib/pagination";
import { rethrowFinance, requireAdminId, requireMemberProfileId, setActor, writeAudit, type Tx } from "@/app/api/features/finance/access";
import { reverseEntry } from "@/app/api/features/finance/posting";
import prisma from "@/lib/prisma";
import { LedgerEntryType, SettlementMethod, SettlementStatus } from "@/prisma/generated/enums";
import type { CreateSettlementInput, SettlementListQuery } from "@/schema/financeSchema";
import { HTTPException } from "hono/http-exception";

const settlementSelect = {
  id: true,
  walletId: true,
  amountCents: true,
  status: true,
  method: true,
  externalReference: true,
  notes: true,
  postedAt: true,
  voidedAt: true,
  createdAt: true,
  wallet: { select: { memberProfile: { select: { id: true, user: { select: { name: true } } } } } },
} as const;

function toPublic(row: {
  id: string;
  walletId: string;
  amountCents: number;
  status: string;
  method: string;
  externalReference: string | null;
  notes: string | null;
  postedAt: Date | null;
  voidedAt: Date | null;
  createdAt: Date;
  wallet: { memberProfile: { id: string; user: { name: string } } };
}) {
  return {
    id: row.id,
    walletId: row.walletId,
    memberProfileId: row.wallet.memberProfile.id,
    memberName: row.wallet.memberProfile.user.name,
    amountCents: row.amountCents,
    status: row.status,
    method: row.method,
    externalReference: row.externalReference,
    notes: row.notes,
    postedAt: row.postedAt?.toISOString() ?? null,
    voidedAt: row.voidedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function lockWalletBalance(tx: Tx, walletId: string): Promise<number> {
  const rows = await tx.$queryRaw<Array<{ cachedBalanceCents: number }>>`
    SELECT "cachedBalanceCents" FROM wallets WHERE id = ${walletId} FOR UPDATE
  `;
  const row = rows[0];

  if (!row) {
    throw new HTTPException(404, { message: "Wallet not found" });
  }

  return row.cachedBalanceCents;
}

export const settlementService = {
  list: async (query: SettlementListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where = {
      ...(query.walletId ? { walletId: query.walletId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.payment_settlements.findMany({
        where,
        select: settlementSelect,
        skip,
        take,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      prisma.payment_settlements.count({ where }),
    ]);

    return { data: rows.map(toPublic), meta: { page, limit, total } };
  },

  mine: async () => {
    const memberProfileId = await requireMemberProfileId();
    const wallet = await prisma.wallets.findUnique({
      where: { memberProfileId },
      select: { id: true },
    });

    if (!wallet) {
      return { data: [], meta: { page: 1, limit: 50, total: 0 } };
    }

    const rows = await prisma.payment_settlements.findMany({
      where: { walletId: wallet.id },
      select: settlementSelect,
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return { data: rows.map(toPublic), meta: { page: 1, limit: 50, total: rows.length } };
  },

  create: async (input: CreateSettlementInput) => {
    const actorUserId = await requireAdminId();
    const wallet = await prisma.wallets.findUnique({
      where: { id: input.walletId },
      select: { id: true, cachedBalanceCents: true },
    });

    if (!wallet) {
      throw new HTTPException(404, { message: "Wallet not found" });
    }

    if (input.amountCents > wallet.cachedBalanceCents) {
      throw new HTTPException(409, { message: "Settlement exceeds the available balance." });
    }

    try {
      const createdId = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const created = await tx.payment_settlements.create({
          data: {
            walletId: input.walletId,
            amountCents: input.amountCents,
            method: input.method as SettlementMethod,
            externalReference: input.externalReference ?? null,
            notes: input.notes ?? null,
            createdByUserId: actorUserId,
          },
          select: { id: true },
        });
        await writeAudit(tx, {
          actorUserId,
          action: "settlement.create",
          entityType: "payment_settlements",
          entityId: created.id,
          after: {
            walletId: input.walletId,
            amountCents: input.amountCents,
            method: input.method,
            status: "pending",
          },
        });
        return created.id;
      });
      const row = await prisma.payment_settlements.findUniqueOrThrow({
        where: { id: createdId },
        select: settlementSelect,
      });
      return toPublic(row);
    } catch (error) {
      rethrowFinance(error);
    }
  },

  post: async (id: string) => {
    const actorUserId = await requireAdminId();

    try {
      await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const locked = await tx.$queryRaw<Array<{ id: string; status: string; walletId: string; amountCents: number }>>`
          SELECT id, status::text AS status, "walletId", "amountCents"
          FROM payment_settlements
          WHERE id = ${id}
          FOR UPDATE
        `;
        const current = locked[0];

        if (!current) {
          throw new HTTPException(404, { message: "Settlement not found" });
        }

        if (current.status !== SettlementStatus.pending) {
          throw new HTTPException(409, { message: "Only a pending settlement can be posted." });
        }

        const balance = await lockWalletBalance(tx, current.walletId);

        if (current.amountCents > balance) {
          throw new HTTPException(409, { message: "Settlement exceeds the available balance." });
        }

        await tx.ledger_entries.create({
          data: {
            walletId: current.walletId,
            amountCents: -current.amountCents,
            entryType: LedgerEntryType.settlement_debit,
            paymentSettlementId: current.id,
            idempotencyKey: `settlement:${current.id}`,
            memo: "settlement",
          },
        });
        const postedAt = new Date();
        const updated = await tx.payment_settlements.updateMany({
          where: { id, status: SettlementStatus.pending },
          data: { status: SettlementStatus.posted, postedAt },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "Only a pending settlement can be posted." });
        }

        await writeAudit(tx, {
          actorUserId,
          action: "settlement.post",
          entityType: "payment_settlements",
          entityId: id,
          after: { status: "posted", amountCents: current.amountCents, postedAt: postedAt.toISOString() },
        });
      });
      const row = await prisma.payment_settlements.findUniqueOrThrow({ where: { id }, select: settlementSelect });
      return toPublic(row);
    } catch (error) {
      rethrowFinance(error);
    }
  },

  void: async (id: string) => {
    const actorUserId = await requireAdminId();

    try {
      await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
          SELECT id, status::text AS status
          FROM payment_settlements
          WHERE id = ${id}
          FOR UPDATE
        `;
        const current = locked[0];

        if (!current) {
          throw new HTTPException(404, { message: "Settlement not found" });
        }

        if (current.status === SettlementStatus.voided) {
          throw new HTTPException(409, { message: "This settlement is already voided." });
        }

        if (current.status === SettlementStatus.posted) {
          const debit = await tx.ledger_entries.findFirst({
            where: { paymentSettlementId: id, entryType: LedgerEntryType.settlement_debit },
            select: { id: true },
          });

          if (!debit) {
            throw new HTTPException(409, { message: "The settlement debit is missing." });
          }

          await reverseEntry(tx, debit.id);
        }

        const voidedAt = new Date();
        const updated = await tx.payment_settlements.updateMany({
          where: { id, status: current.status === SettlementStatus.posted ? SettlementStatus.posted : SettlementStatus.pending },
          data: { status: SettlementStatus.voided, voidedAt },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "This settlement cannot be voided." });
        }

        await writeAudit(tx, {
          actorUserId,
          action: "settlement.void",
          entityType: "payment_settlements",
          entityId: id,
          after: { status: "voided", voidedAt: voidedAt.toISOString() },
        });
      });
      const row = await prisma.payment_settlements.findUniqueOrThrow({ where: { id }, select: settlementSelect });
      return toPublic(row);
    } catch (error) {
      rethrowFinance(error);
    }
  },
};
