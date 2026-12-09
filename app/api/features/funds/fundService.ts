import { getPaginationQuery } from "@/app/api/lib/pagination";
import {
  requireAdminId,
  rethrowFinance,
  setActor,
  writeAudit,
} from "@/app/api/features/finance/access";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import { MemberStatus } from "@/prisma/generated/enums";
import type {
  CreateMemberFundInput,
  MemberFundEntry,
  MemberFundListQuery,
} from "@/schema/memberFundSchema";
import { HTTPException } from "hono/http-exception";

function toPublic(row: {
  id: string;
  memberProfileId: string;
  amountCents: number;
  month: string;
  createdAt: Date;
  updatedAt: Date;
  memberProfile: { user: { name: string } };
}): MemberFundEntry {
  return {
    id: row.id,
    memberProfileId: row.memberProfileId,
    memberName: row.memberProfile.user.name,
    amountCents: row.amountCents,
    month: row.month,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const memberInclude = {
  memberProfile: {
    select: {
      user: { select: { name: true } },
    },
  },
} satisfies Prisma.member_fund_entriesInclude;

export const fundService = {
  list: async (query: MemberFundListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where: Prisma.member_fund_entriesWhereInput = {
      ...(query.month ? { month: query.month } : {}),
      ...(query.memberProfileId ? { memberProfileId: query.memberProfileId } : {}),
    };

    const [rows, total] = await prisma.$transaction([
      prisma.member_fund_entries.findMany({
        where,
        skip,
        take,
        orderBy: [{ month: "desc" }, { createdAt: "desc" }, { id: "desc" }],
        include: memberInclude,
      }),
      prisma.member_fund_entries.count({ where }),
    ]);

    return {
      data: rows.map(toPublic),
      meta: { page, limit, total },
    };
  },

  create: async (input: CreateMemberFundInput) => {
    const actorUserId = await requireAdminId();

    try {
      const created = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);

        const member = await tx.member_profiles.findUnique({
          where: { id: input.memberProfileId },
          select: {
            id: true,
            status: true,
            user: { select: { name: true } },
          },
        });

        if (!member) {
          throw new HTTPException(404, { message: "Member not found" });
        }

        if (member.status !== MemberStatus.active) {
          throw new HTTPException(400, { message: "Member must be active" });
        }

        const row = await tx.member_fund_entries.create({
          data: {
            memberProfileId: input.memberProfileId,
            amountCents: input.amountCents,
            month: input.month,
          },
          include: memberInclude,
        });

        const pub = toPublic(row);
        await writeAudit(tx, {
          actorUserId,
          action: "member_fund.create",
          entityType: "member_fund_entries",
          entityId: pub.id,
          after: {
            id: pub.id,
            memberProfileId: pub.memberProfileId,
            memberName: pub.memberName,
            amountCents: pub.amountCents,
            month: pub.month,
          },
        });

        return pub;
      });

      return created;
    } catch (error) {
      rethrowFinance(error);
    }
  },
};
