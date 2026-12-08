import { getPaginationQuery } from "@/app/api/lib/pagination";
import { requireAdminId, requireMemberProfileId } from "@/app/api/features/finance/access";
import prisma from "@/lib/prisma";
import type { WalletListQuery } from "@/schema/financeSchema";

function settlementView(row: {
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
}) {
  return {
    id: row.id,
    walletId: row.walletId,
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

export const walletService = {
  list: async (query: WalletListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where = {
      ...(query.search
        ? {
            OR: [
              { user: { name: { contains: query.search, mode: "insensitive" as const } } },
              { user: { email: { contains: query.search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.member_profiles.findMany({
        where,
        skip,
        take,
        orderBy: { user: { name: "asc" } },
        include: {
          user: { select: { name: true, email: true } },
          wallet: { select: { id: true, cachedBalanceCents: true, currency: true } },
        },
      }),
      prisma.member_profiles.count({ where }),
    ]);

    return {
      data: rows.map((row) => ({
        memberProfileId: row.id,
        memberName: row.user.name,
        email: row.user.email,
        status: row.status,
        walletId: row.wallet?.id ?? null,
        currency: row.wallet?.currency ?? "EUR",
        cachedBalanceCents: row.wallet?.cachedBalanceCents ?? 0,
      })),
      meta: { page, limit, total },
    };
  },

  mine: async () => {
    const memberProfileId = await requireMemberProfileId();
    let wallet = await prisma.wallets.findUnique({
      where: { memberProfileId },
      include: { settlements: { orderBy: { createdAt: "desc" }, take: 50 } },
    });

    if (!wallet) {
      await prisma.wallets.create({
        data: { memberProfileId, currency: "EUR", cachedBalanceCents: 0 },
      });
      wallet = await prisma.wallets.findUnique({
        where: { memberProfileId },
        include: { settlements: { orderBy: { createdAt: "desc" }, take: 50 } },
      });
    }

    return {
      walletId: wallet?.id ?? null,
      currency: "EUR",
      cachedBalanceCents: wallet?.cachedBalanceCents ?? 0,
      settlements: (wallet?.settlements ?? []).map(settlementView),
    };
  },
};
