import { Prisma } from "@/prisma/generated/client";
import { FundKind } from "@/prisma/generated/enums";
import type { Tx } from "./access";

export async function ensureFund(tx: Tx, glovoAccountId: string, kind: FundKind): Promise<string> {
  const existing = await tx.fund_accounts.findUnique({
    where: { glovoAccountId_kind: { glovoAccountId, kind } },
    select: { id: true },
  });

  if (existing) {
    return existing.id;
  }

  const created = await tx.fund_accounts.create({
    data: { glovoAccountId, kind, cachedBalanceCents: 0 },
    select: { id: true },
  });
  return created.id;
}

export async function insertLedger(
  tx: Tx,
  data: Prisma.ledger_entriesUncheckedCreateInput,
): Promise<void> {
  const existing = await tx.ledger_entries.findUnique({
    where: { idempotencyKey: data.idempotencyKey },
    select: { id: true },
  });

  if (existing) {
    return;
  }

  await tx.ledger_entries.create({ data });
}
