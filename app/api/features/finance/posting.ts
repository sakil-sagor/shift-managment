import { Prisma } from "@/prisma/generated/client";
import { FundKind, LedgerEntryType } from "@/prisma/generated/enums";
import type { Tx } from "./access";

const reversalTypeByOriginal = {
  settlement_debit: LedgerEntryType.settlement_reversal,
  expense_debit: LedgerEntryType.expense_reversal,
} as const;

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

export async function ensureWallet(tx: Tx, memberProfileId: string): Promise<string> {
  const existing = await tx.wallets.findUnique({
    where: { memberProfileId },
    select: { id: true },
  });

  if (existing) {
    return existing.id;
  }

  const created = await tx.wallets.create({
    data: { memberProfileId, currency: "EUR", cachedBalanceCents: 0 },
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

export async function reverseEntry(tx: Tx, entryId: string): Promise<void> {
  const original = await tx.ledger_entries.findUnique({ where: { id: entryId } });

  if (!original) {
    return;
  }

  const reversalType = reversalTypeByOriginal[original.entryType as keyof typeof reversalTypeByOriginal];

  if (!reversalType) {
    return;
  }

  await insertLedger(tx, {
    walletId: original.walletId,
    fundAccountId: original.fundAccountId,
    amountCents: -original.amountCents,
    entryType: reversalType,
    workReportId: original.workReportId,
    paymentSettlementId: original.paymentSettlementId,
    expenseId: original.expenseId,
    reversesEntryId: original.id,
    idempotencyKey: `reversal:${original.id}`,
    memo: `reversal of ${original.entryType}`,
  });
}
