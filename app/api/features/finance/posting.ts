import { Prisma } from "@/prisma/generated/client";
import { FundKind, LedgerEntryType } from "@/prisma/generated/enums";
import type { Tx } from "./access";

export const fundKinds = [
  FundKind.rental,
  FundKind.reserve,
  FundKind.maintenance,
  FundKind.remaining,
] as const;

const allocationTypeByKind = {
  rental: LedgerEntryType.rental_allocation,
  reserve: LedgerEntryType.reserve_allocation,
  maintenance: LedgerEntryType.maintenance_allocation,
  remaining: LedgerEntryType.remaining_allocation,
} as const;

const reversalTypeByOriginal = {
  rental_allocation: LedgerEntryType.rental_allocation_reversal,
  reserve_allocation: LedgerEntryType.reserve_allocation_reversal,
  maintenance_allocation: LedgerEntryType.maintenance_allocation_reversal,
  remaining_allocation: LedgerEntryType.remaining_allocation_reversal,
  remaining_distribution_debit: LedgerEntryType.remaining_distribution_reversal,
  profit_distribution: LedgerEntryType.profit_distribution_reversal,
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

export async function creditReportFunds(
  tx: Tx,
  input: {
    glovoAccountId: string;
    workReportId: string;
    rentalCents: number;
    reserveCents: number;
    maintenanceCents: number;
    remainingCents: number;
    funds: Record<(typeof fundKinds)[number], string>;
  },
) {
  const amounts = {
    rental: input.rentalCents,
    reserve: input.reserveCents,
    maintenance: input.maintenanceCents,
    remaining: input.remainingCents,
  } as const;

  for (const kind of fundKinds) {
    const amountCents = amounts[kind];

    if (amountCents <= 0) {
      continue;
    }

    await insertLedger(tx, {
      fundAccountId: input.funds[kind],
      amountCents,
      entryType: allocationTypeByKind[kind],
      workReportId: input.workReportId,
      idempotencyKey: `${kind}:${input.workReportId}`,
      memo: `${kind} allocation`,
    });
  }
}

export async function creditMemberShare(
  tx: Tx,
  input: {
    remainingFundId: string;
    walletId: string;
    distributionAllocationId: string;
    amountCents: number;
  },
) {
  if (input.amountCents <= 0) {
    return;
  }

  await insertLedger(tx, {
    fundAccountId: input.remainingFundId,
    amountCents: -input.amountCents,
    entryType: LedgerEntryType.remaining_distribution_debit,
    distributionAllocationId: input.distributionAllocationId,
    idempotencyKey: `remaining-debit:${input.distributionAllocationId}`,
    memo: "remaining distribution",
  });
  await insertLedger(tx, {
    walletId: input.walletId,
    amountCents: input.amountCents,
    entryType: LedgerEntryType.profit_distribution,
    distributionAllocationId: input.distributionAllocationId,
    idempotencyKey: `profit:${input.distributionAllocationId}`,
    memo: "profit distribution",
  });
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
    distributionAllocationId: original.distributionAllocationId,
    paymentSettlementId: original.paymentSettlementId,
    expenseId: original.expenseId,
    reversesEntryId: original.id,
    idempotencyKey: `reversal:${original.id}`,
    memo: `reversal of ${original.entryType}`,
  });
}
