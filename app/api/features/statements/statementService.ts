import { requireAdminId } from "@/app/api/features/finance/access";
import { getPaginationQuery } from "@/app/api/lib/pagination";
import { addCalendarDays, madridLocalToUtc } from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import type {
  StatementDayRow,
  StatementDaysQuery,
  StatementDaysResponse,
  StatementListQuery,
  StatementMemberRow,
} from "@/schema/statementSchema";
import { HTTPException } from "hono/http-exception";

function rangeBounds(from: string, to: string): { gte: Date; lt: Date } {
  try {
    return {
      gte: madridLocalToUtc(from, "00:00"),
      lt: madridLocalToUtc(addCalendarDays(to, 1), "00:00"),
    };
  } catch {
    throw new HTTPException(400, { message: "Enter a valid date." });
  }
}

function hoursFromMinutes(totalMinutes: number): number {
  return totalMinutes / 60;
}

function avgOrdersPerHour(orders: number, hours: number): number | null {
  if (hours === 0) {
    return null;
  }

  return orders / hours;
}

function toMemberRow(row: {
  memberProfileId: string;
  name: string;
  totalMinutes: number;
  totalIncomeCents: number;
  totalOrders: number;
}): StatementMemberRow {
  const totalHours = hoursFromMinutes(Number(row.totalMinutes));
  const totalOrders = Number(row.totalOrders);

  return {
    memberProfileId: row.memberProfileId,
    name: row.name,
    totalHours,
    totalIncomeCents: Number(row.totalIncomeCents),
    totalOrders,
    avgOrdersPerHour: avgOrdersPerHour(totalOrders, totalHours),
  };
}

function toDayRow(row: {
  date: string;
  totalMinutes: number;
  incomeCents: number;
  orders: number;
}): StatementDayRow {
  const hours = hoursFromMinutes(Number(row.totalMinutes));
  const orders = Number(row.orders);

  return {
    date: row.date,
    hours,
    incomeCents: Number(row.incomeCents),
    orders,
    avgOrdersPerHour: avgOrdersPerHour(orders, hours),
  };
}

export const statementService = {
  list: async (query: StatementListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const range = rangeBounds(query.from, query.to);
    const aggParts: Prisma.Sql[] = [
      Prisma.sql`r.status = 'accepted'::"WorkReportStatus"`,
      Prisma.sql`a."memberProfileId" IS NOT NULL`,
      Prisma.sql`r."actualStartsAt" >= ${range.gte}`,
      Prisma.sql`r."actualStartsAt" < ${range.lt}`,
    ];

    if (query.glovoAccountId) {
      aggParts.push(Prisma.sql`a."glovoAccountId" = ${query.glovoAccountId}`);
    }

    const [rows, countRows] = await Promise.all([
      prisma.$queryRaw<
        Array<{
          memberProfileId: string;
          name: string;
          totalMinutes: number;
          totalIncomeCents: number;
          totalOrders: number;
        }>
      >`
        SELECT
          m.id AS "memberProfileId",
          u.name AS "name",
          COALESCE(agg."totalMinutes", 0)::int AS "totalMinutes",
          COALESCE(agg."totalIncomeCents", 0)::int AS "totalIncomeCents",
          COALESCE(agg."totalOrders", 0)::int AS "totalOrders"
        FROM member_profiles m
        JOIN users u ON u.id = m."userId"
        LEFT JOIN (
          SELECT
            a."memberProfileId" AS "memberProfileId",
            COALESCE(SUM(r."minutesWorked"), 0)::int AS "totalMinutes",
            COALESCE(
              SUM(r."grossEarningsCents") FILTER (WHERE r."grossEarningsCents" IS NOT NULL),
              0
            )::int AS "totalIncomeCents",
            COALESCE(SUM(r."completedOrders"), 0)::int AS "totalOrders"
          FROM work_reports r
          JOIN shift_assignments a ON a.id = r."shiftAssignmentId"
          WHERE ${Prisma.join(aggParts, " AND ")}
          GROUP BY a."memberProfileId"
        ) agg ON agg."memberProfileId" = m.id
        WHERE u.role IS DISTINCT FROM 'admin'
        ORDER BY u.name ASC, m.id ASC
        LIMIT ${take}
        OFFSET ${skip}
      `,
      prisma.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total
        FROM member_profiles m
        JOIN users u ON u.id = m."userId"
        WHERE u.role IS DISTINCT FROM 'admin'
      `,
    ]);

    return {
      data: rows.map(toMemberRow),
      meta: {
        page,
        limit,
        total: Number(countRows[0]?.total ?? 0),
      },
    };
  },

  days: async (
    memberProfileId: string,
    query: StatementDaysQuery,
  ): Promise<StatementDaysResponse> => {
    await requireAdminId();
    const range = rangeBounds(query.from, query.to);

    const member = await prisma.member_profiles.findUnique({
      where: { id: memberProfileId },
      select: {
        id: true,
        user: { select: { name: true, role: true } },
      },
    });

    if (!member || member.user.role === "admin") {
      throw new HTTPException(404, { message: "Member not found" });
    }

    const dayParts: Prisma.Sql[] = [
      Prisma.sql`r.status = 'accepted'::"WorkReportStatus"`,
      Prisma.sql`a."memberProfileId" = ${memberProfileId}`,
      Prisma.sql`r."actualStartsAt" >= ${range.gte}`,
      Prisma.sql`r."actualStartsAt" < ${range.lt}`,
    ];

    if (query.glovoAccountId) {
      dayParts.push(Prisma.sql`a."glovoAccountId" = ${query.glovoAccountId}`);
    }

    const rows = await prisma.$queryRaw<
      Array<{
        date: string;
        totalMinutes: number;
        incomeCents: number;
        orders: number;
      }>
    >`
      SELECT
        to_char(
          (r."actualStartsAt" AT TIME ZONE 'Europe/Madrid'),
          'YYYY-MM-DD'
        ) AS "date",
        COALESCE(SUM(r."minutesWorked"), 0)::int AS "totalMinutes",
        COALESCE(
          SUM(r."grossEarningsCents") FILTER (WHERE r."grossEarningsCents" IS NOT NULL),
          0
        )::int AS "incomeCents",
        COALESCE(SUM(r."completedOrders"), 0)::int AS "orders"
      FROM work_reports r
      JOIN shift_assignments a ON a.id = r."shiftAssignmentId"
      WHERE ${Prisma.join(dayParts, " AND ")}
      GROUP BY 1
      ORDER BY 1 ASC
    `;

    return {
      memberProfileId: member.id,
      name: member.user.name,
      days: rows.map(toDayRow),
    };
  },
};
