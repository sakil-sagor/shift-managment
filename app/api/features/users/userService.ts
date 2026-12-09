import { getPaginationQuery } from "@/app/api/lib/pagination";
import { getSession } from "@/lib/auth";
import { addCalendarDays, formatMadrid, madridLocalToUtc } from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import { AssignmentStatus } from "@/prisma/generated/enums";
import type { PaginationQuery } from "@/schema/paginationSchema";
import type {
  ProxyWorkSummaryQuery,
  ProxyWorkSummaryResponse,
  ProxyWorkSummaryRow,
  ProxyWorkSummaryTotals,
  UserMatrixQuery,
  UserMatrixResponse,
  UserMatrixRow,
} from "@/schema/userSchema";
import { countedHoursFromRange } from "@/lib/work-hours";
import { ProxyPaymentStatus } from "@/prisma/generated/enums";
import { HTTPException } from "hono/http-exception";

const userPublicSelect = {
  id: true,
  name: true,
  email: true,
  createdAt: true,
  updatedAt: true,
  banned: true,
  image: true,
  role: true,
  emailVerified: true,
} as const;

// totalPoints is not a users column. Profile screens still read the field.
function withRewardPoints<T extends object>(user: T) {
  return {
    ...user,
    totalPoints: 0,
  };
}

function matrixRangeBounds(from: string, to: string): { gte: Date; lt: Date } {
  try {
    return {
      gte: madridLocalToUtc(from, "00:00"),
      lt: madridLocalToUtc(addCalendarDays(to, 1), "00:00"),
    };
  } catch {
    throw new HTTPException(400, { message: "Enter a valid date." });
  }
}

const matrixAssignmentSelect = {
  id: true,
  startsAt: true,
  endsAt: true,
  status: true,
  memberProfileId: true,
  proxyWorkerId: true,
  glovoAccount: { select: { label: true } },
  workReport: {
    select: {
      minutesWorked: true,
      grossEarningsCents: true,
      status: true,
    },
  },
  proxyPayment: {
    select: {
      amountCents: true,
    },
  },
} satisfies Prisma.shift_assignmentsSelect;

type MatrixAssignmentRow = Prisma.shift_assignmentsGetPayload<{
  select: typeof matrixAssignmentSelect;
}>;

function assigneeWhere(
  memberProfileId: string | null,
  proxyWorkerId: string | null,
): Prisma.shift_assignmentsWhereInput {
  const clauses: Prisma.shift_assignmentsWhereInput[] = [];

  if (memberProfileId) {
    clauses.push({ memberProfileId });
  }

  if (proxyWorkerId) {
    clauses.push({ proxyWorkerId });
  }

  if (clauses.length === 0) {
    return { id: "__none__" };
  }

  if (clauses.length === 1) {
    return clauses[0]!;
  }

  return { OR: clauses };
}

function toMatrixRow(
  row: MatrixAssignmentRow,
  kind: "completed" | "upcoming",
): UserMatrixRow {
  const start = formatMadrid(row.startsAt);
  const end = formatMadrid(row.endsAt);
  const report = row.workReport;

  const hours =
    kind === "completed" && report
      ? report.minutesWorked / 60
      : countedHoursFromRange(row.startsAt, row.endsAt);

  let incomeCents: number | null = null;
  if (kind === "completed") {
    if (row.proxyWorkerId) {
      incomeCents = row.proxyPayment?.amountCents ?? null;
    } else if (report?.grossEarningsCents != null) {
      incomeCents = report.grossEarningsCents;
    }
  }

  return {
    id: row.id,
    date: start.date,
    endDate: end.date,
    startTime: start.time,
    endTime: end.time,
    hours,
    incomeCents,
    kind,
    assignmentStatus: row.status,
    reportStatus: report?.status ?? null,
    glovoAccountLabel: row.glovoAccount.label,
  };
}

export const userService = {
  // Get all users
  getUsers: async (query: PaginationQuery) => {
    const session = await getSession();

    const { skip, take, page, limit } = getPaginationQuery(query);
    const [users, total] = await prisma.$transaction([
      prisma.users.findMany({
        where: {
          NOT: {
            id: session?.user?.id,
          },
          ...(query.search
            ? {
                OR: [
                  {
                    name: {
                      contains: query.search,
                      mode: "insensitive",
                    },
                  },
                  {
                    email: {
                      contains: query.search,
                      mode: "insensitive",
                    },
                  },
                ],
              }
            : {}),
        },
        skip,
        take,
        orderBy: {
          id: "desc",
        },
      }),
      prisma.users.count({
        where: {
          NOT: {
            id: session?.user?.id,
          },
          ...(query.search
            ? {
                OR: [
                  {
                    name: {
                      contains: query.search,
                      mode: "insensitive",
                    },
                  },
                  {
                    email: {
                      contains: query.search,
                      mode: "insensitive",
                    },
                  },
                ],
              }
            : {}),
        },
      }),
    ]);

    return {
      data: users,
      meta: {
        page,
        limit,
        total,
      },
    };
  },

  // Get user suggestions for search
  getUserSuggestions: async (query: { search: string; limit?: string }) => {
    const session = await getSession();
    const limit = parseInt(query.limit || "5");

    const users = await prisma.users.findMany({
      where: {
        NOT: {
          id: session?.user?.id,
        },
        OR: [
          {
            name: {
              contains: query.search,
              mode: "insensitive",
            },
          },
          {
            email: {
              contains: query.search,
              mode: "insensitive",
            },
          },
        ],
      },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
      },
      take: limit,
      orderBy: {
        name: "asc",
      },
    });

    return users;
  },

  // Get current user profile
  getCurrentUser: async () => {
    const session = await getSession();
    if (!session?.user?.id) {
      throw new HTTPException(401, {
        message: "Unauthorized",
      });
    }

    const user = await prisma.users.findUnique({
      where: {
        id: session.user.id,
      },
      select: userPublicSelect,
    });

    if (!user) {
      throw new HTTPException(404, {
        message: "User not found",
      });
    }

    return withRewardPoints(user);
  },

  // Update current user profile
  updateCurrentUser: async (data: {
    name?: string;
    email?: string;
    image?: string;
  }) => {
    const session = await getSession();
    if (!session?.user?.id) {
      throw new HTTPException(401, {
        message: "Unauthorized",
      });
    }

    const updatedUser = await prisma.users.update({
      where: {
        id: session.user.id,
      },
      data: {
        ...(data.name && { name: data.name }),
        ...(data.email && { email: data.email }),
        ...(data.image && { image: data.image }),
      },
      select: userPublicSelect,
    });

    return withRewardPoints(updatedUser);
  },

  // Get user by id
  getUser: async (id: string) => {
    const user = await prisma.users.findUnique({
      where: {
        id,
      },
      select: userPublicSelect,
    });

    if (!user) {
      throw new HTTPException(404, {
        message: "User not found",
      });
    }

    return withRewardPoints(user);
  },

  getUserMatrix: async (
    userId: string,
    query: UserMatrixQuery,
  ): Promise<UserMatrixResponse> => {
    const user = await prisma.users.findUnique({
      where: { id: userId },
      select: {
        id: true,
        memberProfile: { select: { id: true } },
        proxyWorkerLink: { select: { id: true } },
      },
    });

    if (!user) {
      throw new HTTPException(404, { message: "User not found" });
    }

    const memberProfileId = user.memberProfile?.id ?? null;
    const proxyWorkerId = user.proxyWorkerLink?.id ?? null;
    const profile = { memberProfileId, proxyWorkerId };
    const { skip, take, page, limit } = getPaginationQuery(query);

    if (!memberProfileId && !proxyWorkerId) {
      return {
        data: [],
        meta: { page, limit, total: 0 },
        profile,
      };
    }

    const range = matrixRangeBounds(query.from, query.to);
    const now = new Date();
    const tab = query.tab ?? "completed";

    // Completed: approved, ended (endsAt <= now), startsAt within Madrid range.
    // Upcoming: approved, startsAt >= now, and within Madrid range.
    const completedWhere: Prisma.shift_assignmentsWhereInput = {
      ...assigneeWhere(memberProfileId, proxyWorkerId),
      status: AssignmentStatus.approved,
      endsAt: { lte: now },
      startsAt: { gte: range.gte, lt: range.lt },
    };

    const upcomingStartGte = now > range.gte ? now : range.gte;
    const upcomingWhere: Prisma.shift_assignmentsWhereInput = {
      ...assigneeWhere(memberProfileId, proxyWorkerId),
      status: AssignmentStatus.approved,
      startsAt: { gte: upcomingStartGte, lt: range.lt },
    };

    const filter = tab === "upcoming" ? upcomingWhere : completedWhere;

    const [rows, total] = await prisma.$transaction([
      prisma.shift_assignments.findMany({
        where: filter,
        select: matrixAssignmentSelect,
        orderBy:
          tab === "upcoming"
            ? [{ startsAt: "asc" }, { id: "asc" }]
            : [{ startsAt: "desc" }, { id: "desc" }],
        skip,
        take,
      }),
      prisma.shift_assignments.count({ where: filter }),
    ]);

    return {
      data: rows.map((row) => toMatrixRow(row, tab)),
      meta: { page, limit, total },
      profile,
    };
  },

  getProxyWorkSummary: async (
    query: ProxyWorkSummaryQuery,
  ): Promise<ProxyWorkSummaryResponse> => {
    const session = await getSession();
    if (!session?.user?.id) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }

    if (session.user.role !== "proxy_worker") {
      throw new HTTPException(403, { message: "Forbidden" });
    }

    const user = await prisma.users.findUnique({
      where: { id: session.user.id },
      select: {
        proxyWorkerLink: { select: { id: true } },
      },
    });

    const proxyWorkerId = user?.proxyWorkerLink?.id ?? null;
    const { skip, take, page, limit } = getPaginationQuery(query);

    const emptyTotals: ProxyWorkSummaryTotals = {
      totalIncomeCents: 0,
      totalOrders: 0,
      totalHours: 0,
      averageOrdersPerHour: null,
      paidCount: 0,
      unpaidCount: 0,
      paidIncomeCents: 0,
      unpaidIncomeCents: 0,
    };

    if (!proxyWorkerId) {
      return {
        data: [],
        meta: { page, limit, total: 0 },
        totals: emptyTotals,
      };
    }

    const range = matrixRangeBounds(query.from, query.to);
    const now = new Date();

    const where: Prisma.shift_assignmentsWhereInput = {
      proxyWorkerId,
      status: AssignmentStatus.approved,
      endsAt: { lte: now },
      startsAt: { gte: range.gte, lt: range.lt },
    };

    const summarySelect = {
      id: true,
      startsAt: true,
      endsAt: true,
      workReport: {
        select: {
          minutesWorked: true,
          completedOrders: true,
        },
      },
      proxyPayment: {
        select: {
          amountCents: true,
          status: true,
        },
      },
    } satisfies Prisma.shift_assignmentsSelect;

    const [rows, total, allForTotals] = await prisma.$transaction([
      prisma.shift_assignments.findMany({
        where,
        select: summarySelect,
        orderBy: [{ startsAt: "desc" }, { id: "desc" }],
        skip,
        take,
      }),
      prisma.shift_assignments.count({ where }),
      prisma.shift_assignments.findMany({
        where,
        select: summarySelect,
        orderBy: [{ startsAt: "desc" }, { id: "desc" }],
      }),
    ]);

    const toSummaryRow = (
      row: (typeof rows)[number],
    ): ProxyWorkSummaryRow => {
      const start = formatMadrid(row.startsAt);
      const report = row.workReport;
      const hours = report
        ? report.minutesWorked / 60
        : countedHoursFromRange(row.startsAt, row.endsAt);
      const completedOrders = report?.completedOrders ?? null;
      const averageOrdersPerHour =
        completedOrders === null || hours <= 0
          ? null
          : completedOrders / hours;
      const paymentStatus =
        row.proxyPayment?.status === ProxyPaymentStatus.paid
          ? ("paid" as const)
          : ("unpaid" as const);

      return {
        id: row.id,
        date: start.date,
        hours,
        incomeCents: row.proxyPayment?.amountCents ?? null,
        completedOrders,
        averageOrdersPerHour,
        paymentStatus,
      };
    };

    const totals = allForTotals.reduce<ProxyWorkSummaryTotals>(
      (acc, row) => {
        const summary = toSummaryRow(row);
        const income = summary.incomeCents ?? 0;
        const orders = summary.completedOrders ?? 0;

        acc.totalIncomeCents += income;
        acc.totalOrders += orders;
        acc.totalHours += summary.hours;

        if (summary.paymentStatus === "paid") {
          acc.paidCount += 1;
          acc.paidIncomeCents += income;
        } else {
          acc.unpaidCount += 1;
          acc.unpaidIncomeCents += income;
        }

        return acc;
      },
      { ...emptyTotals },
    );

    totals.averageOrdersPerHour =
      totals.totalHours <= 0
        ? null
        : totals.totalOrders / totals.totalHours;

    return {
      data: rows.map(toSummaryRow),
      meta: { page, limit, total },
      totals,
    };
  },

  // Get leaderboard data with user stats
  // getLeaderboard: async (query: PaginationQuery) => {
  //   const { skip, take, page, limit } = getPaginationQuery(query);

  //   const [users, total] = await prisma.$transaction([
  //     prisma.users.findMany({
  //       where: {
  //         OR: [
  //           { banned: false },
  //           { banned: null }
  //         ],
  //         totalPoints: {
  //           gt: 0,
  //         },
  //         AND: [
  //           {
  //             OR: [
  //               { role: { not: "admin" } },
  //               { role: null }
  //             ]
  //           }
  //         ],
  //       },
  //       select: {
  //         id: true,
  //         name: true,
  //         email: true,
  //         image: true,
  //         totalPoints: true,
  //         createdAt: true,
  //         _count: {
  //           select: {
  //             exerciseSetups: {
  //               where: {
  //                 isPublic: true,
  //                 blocked: false,
  //               },
  //             },
  //             ExerciseLibraryVideo: {
  //               where: {
  //                 isPublic: true,
  //                 blocked: false,
  //               },
  //             },
  //             views: true,
  //             ratings: true,
  //             reactions: {
  //               where: {
  //                 reaction: "LIKE",
  //               },
  //             },
  //           },
  //         },
  //       },
  //       orderBy: {
  //         totalPoints: "desc",
  //       },
  //       skip,
  //       take,
  //     }),
  //     prisma.users.count({
  //       where: {
  //         OR: [
  //           { banned: false },
  //           { banned: null }
  //         ],
  //         totalPoints: {
  //           gt: 0,
  //         },
  //         AND: [
  //           {
  //             OR: [
  //               { role: { not: "admin" } },
  //               { role: null }
  //             ]
  //           }
  //         ],
  //       },
  //     }),
  //   ]);

  //   // Transform data to include computed stats
  //   const leaderboardData = users.map((user, index) => ({
  //     ...user,
  //     rank: skip + index + 1,
  //     exerciseSetupCount: user._count.exerciseSetups,
  //     exerciseLibraryCount: user._count.ExerciseLibraryVideo,
  //     totalVideos: user._count.exerciseSetups + user._count.ExerciseLibraryVideo,
  //     viewsCount: user._count.views,
  //     ratingsCount: user._count.ratings,
  //     likesCount: user._count.reactions,
  //   }));

  //   return {
  //     data: leaderboardData,
  //     meta: {
  //       page,
  //       limit,
  //       total,
  //       totalPages: Math.ceil(total / limit),
  //     },
  //   };
  // },
};
