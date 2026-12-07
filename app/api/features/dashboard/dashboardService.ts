import { auditLogService } from "@/app/api/features/audit-logs/auditLogService";
import { requireAdminId, requireMemberProfileId } from "@/app/api/features/finance/access";
import { fundService } from "@/app/api/features/funds/fundService";
import { proxyPaymentService } from "@/app/api/features/proxy-payments/proxyPaymentService";
import { walletService } from "@/app/api/features/wallets/walletService";
import { workReportService } from "@/app/api/features/work-reports/workReportService";
import { addCalendarDays, formatMadrid, madridLocalToUtc } from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import {
  AssignmentStatus,
  FinancialPeriodStatus,
  GlovoAccountStatus,
  MemberStatus,
  SettlementStatus,
  ShiftStatus,
  WorkReportStatus,
} from "@/prisma/generated/enums";
import type {
  AdminDashboard,
  DashboardRangeQuery,
  DashboardShiftCard,
  FundBalance,
  MemberActivityRow,
  MemberDashboard,
  PostedSnapshotTotals,
  SettlementTotals,
} from "@/schema/dashboardSchema";
import { HTTPException } from "hono/http-exception";

const ACTIVITY_LIMIT = 8;
const LIST_LIMIT = 5;

const shiftCardSelect = {
  id: true,
  shiftId: true,
  startsAt: true,
  endsAt: true,
  status: true,
  glovoAccount: { select: { label: true } },
} satisfies Prisma.shift_assignmentsSelect;

type ShiftCardRow = Prisma.shift_assignmentsGetPayload<{ select: typeof shiftCardSelect }>;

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

function rangeLabel(query: DashboardRangeQuery) {
  return {
    from: query.from,
    to: query.to,
    timeZone: "Europe/Madrid" as const,
  };
}

function cents(value: number | null | undefined): number {
  return value ?? 0;
}

function fundBalance(available: boolean, amount: number): FundBalance {
  if (!available) {
    return { available: false, cachedBalanceCents: null };
  }

  return { available: true, cachedBalanceCents: amount };
}

function sumKind(
  rows: Array<{ kind: string; cachedBalanceCents: number }>,
  kind: string,
): number {
  return rows.reduce((sum, row) => (row.kind === kind ? sum + row.cachedBalanceCents : sum), 0);
}

function settlementBucket(
  rows: Array<{
    status: SettlementStatus;
    _count: { _all: number };
    _sum: { amountCents: number | null };
  }>,
  status: SettlementStatus,
): SettlementTotals {
  const row = rows.find((item) => item.status === status);

  return {
    count: row?._count._all ?? 0,
    amountCents: cents(row?._sum.amountCents),
  };
}

function toShiftCard(row: ShiftCardRow): DashboardShiftCard {
  const start = formatMadrid(row.startsAt);
  const end = formatMadrid(row.endsAt);

  return {
    id: row.id,
    shiftId: row.shiftId,
    date: start.date,
    endDate: end.date,
    startTime: start.time,
    endTime: end.time,
    glovoAccountLabel: row.glovoAccount.label,
    status: row.status === AssignmentStatus.approved ? "approved" : "requested",
  };
}

async function fundKindsAvailable(): Promise<{ rental: boolean; remaining: boolean }> {
  const rows = await prisma.$queryRaw<Array<{ enumlabel: string }>>`
    SELECT e.enumlabel
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'FundKind'
  `;
  const labels = new Set(rows.map((row) => row.enumlabel));

  return {
    rental: labels.has("rental"),
    remaining: labels.has("remaining"),
  };
}

async function memberActivity(range: { gte: Date; lt: Date }): Promise<MemberActivityRow[]> {
  const rows = await prisma.$queryRaw<
    Array<{
      memberProfileId: string;
      memberName: string;
      totalMinutes: number;
      completedOrders: number;
    }>
  >`
    SELECT
      a."memberProfileId" AS "memberProfileId",
      u.name AS "memberName",
      COALESCE(SUM(r."minutesWorked"), 0)::int AS "totalMinutes",
      COALESCE(SUM(r."completedOrders"), 0)::int AS "completedOrders"
    FROM work_reports r
    JOIN shift_assignments a ON a.id = r."shiftAssignmentId"
    JOIN member_profiles m ON m.id = a."memberProfileId"
    JOIN users u ON u.id = m."userId"
    WHERE r.status = 'accepted'::"WorkReportStatus"
      AND a."memberProfileId" IS NOT NULL
      AND r."actualStartsAt" >= ${range.gte}
      AND r."actualStartsAt" < ${range.lt}
    GROUP BY a."memberProfileId", u.name
    ORDER BY SUM(r."minutesWorked") DESC, u.name ASC
    LIMIT ${LIST_LIMIT}
  `;

  return rows.map((row) => ({
    memberProfileId: row.memberProfileId,
    memberName: row.memberName,
    totalMinutes: Number(row.totalMinutes),
    completedOrders: Number(row.completedOrders),
  }));
}

export const dashboardService = {
  admin: async (query: DashboardRangeQuery): Promise<AdminDashboard> => {
    await requireAdminId();
    const range = rangeBounds(query.from, query.to);
    const now = new Date();
    const reportWindow = { actualStartsAt: { gte: range.gte, lt: range.lt } };

    const [
      glovoAccountTotal,
      glovoAccountActive,
      memberTotal,
      memberActive,
      scheduledShifts,
      inProgressShifts,
      pendingShiftRequests,
      review,
      acceptedReports,
      performance,
      activityRows,
      funds,
      kinds,
      posted,
      calculatedNotPostedCount,
      walletSum,
      settlementGroups,
      outstanding,
      audit,
    ] = await Promise.all([
      prisma.glovo_accounts.count(),
      prisma.glovo_accounts.count({ where: { status: GlovoAccountStatus.active } }),
      prisma.member_profiles.count(),
      prisma.member_profiles.count({ where: { status: MemberStatus.active } }),
      prisma.shifts.count({
        where: { status: ShiftStatus.scheduled, startsAt: { gte: range.gte, lt: range.lt } },
      }),
      prisma.shift_assignments.count({
        where: {
          status: AssignmentStatus.approved,
          startsAt: { lte: now },
          endsAt: { gt: now },
          shift: { status: ShiftStatus.scheduled },
        },
      }),
      prisma.shift_assignments.count({ where: { status: AssignmentStatus.requested } }),
      workReportService.list({
        page: 1,
        limit: LIST_LIMIT,
        status: WorkReportStatus.submitted,
        from: query.from,
        to: query.to,
      }),
      prisma.work_reports.count({
        where: { status: WorkReportStatus.accepted, ...reportWindow },
      }),
      workReportService.performance({ from: query.from, to: query.to }),
      memberActivity(range),
      fundService.list({}),
      fundKindsAvailable(),
      prisma.work_reports.aggregate({
        where: {
          ...reportWindow,
          financialPeriod: { status: FinancialPeriodStatus.posted },
        },
        _sum: {
          grossEarningsCents: true,
          rentalCents: true,
          reserveCents: true,
          maintenanceCents: true,
          remainingCents: true,
        },
      }),
      prisma.financial_periods.count({ where: { status: FinancialPeriodStatus.calculated } }),
      prisma.wallets.aggregate({ _sum: { cachedBalanceCents: true } }),
      prisma.payment_settlements.groupBy({
        by: ["status"],
        where: { status: { in: [SettlementStatus.pending, SettlementStatus.posted] } },
        _count: { _all: true },
        _sum: { amountCents: true },
      }),
      proxyPaymentService.outstanding(),
      auditLogService.list({
        page: 1,
        limit: ACTIVITY_LIMIT,
        from: query.from,
        to: query.to,
      }),
    ]);

    return {
      range: rangeLabel(query),
      operations: {
        glovoAccountTotal,
        glovoAccountActive,
        memberTotal,
        memberActive,
        scheduledShifts,
        inProgressShifts,
        pendingShiftRequests,
        reportsAwaitingReview: review.meta.total,
        acceptedReports,
      },
      work: {
        performance,
        memberActivity: activityRows,
        awaitingReview: review.data.map((row): AdminDashboard["work"]["awaitingReview"][number] => ({
          id: row.id,
          date: row.date,
          submittedAt: row.submittedAt,
          glovoAccountLabel: row.glovoAccountLabel,
          assigneeKind: row.assigneeKind,
          displayName: row.memberName ?? row.proxyDisplayName ?? "Unknown",
          minutesWorked: row.minutesWorked,
          completedOrders: row.completedOrders,
        })),
      },
      finance: {
        reserve: fundBalance(true, sumKind(funds.data, "reserve")),
        maintenance: fundBalance(true, sumKind(funds.data, "maintenance")),
        rental: fundBalance(kinds.rental, sumKind(funds.data, "rental")),
        remaining: fundBalance(kinds.remaining, sumKind(funds.data, "remaining")),
        posted: {
          grossEarningsCents: cents(posted._sum.grossEarningsCents),
          rentalCents: cents(posted._sum.rentalCents),
          reserveCents: cents(posted._sum.reserveCents),
          maintenanceCents: cents(posted._sum.maintenanceCents),
          remainingCents: cents(posted._sum.remainingCents),
        },
        calculatedNotPostedCount,
        walletBalanceCents: cents(walletSum._sum.cachedBalanceCents),
        pendingSettlements: settlementBucket(settlementGroups, SettlementStatus.pending),
        postedSettlements: settlementBucket(settlementGroups, SettlementStatus.posted),
        outstandingProxyPayments: {
          count: outstanding.count,
          amountCents: outstanding.amountCents,
        },
      },
      activity: audit.data.map(
        (row): AdminDashboard["activity"][number] => ({
          id: row.id,
          actorName: row.actorName,
          action: row.action,
          entityType: row.entityType,
          entityId: row.entityId,
          glovoAccountLabel: row.glovoAccountLabel,
          createdAt: row.createdAt,
        }),
      ),
    };
  },

  member: async (query: DashboardRangeQuery): Promise<MemberDashboard> => {
    const memberProfileId = await requireMemberProfileId();
    const range = rangeBounds(query.from, query.to);
    const now = new Date();
    const ownApproved = {
      memberProfileId,
      status: AssignmentStatus.approved,
      shift: { status: ShiftStatus.scheduled },
    };

    const [
      upcomingApprovedCount,
      upcomingShifts,
      pendingRequestCount,
      pendingRequests,
      completedShiftCount,
      performance,
      reports,
      wallet,
    ] = await Promise.all([
      prisma.shift_assignments.count({
        where: { ...ownApproved, startsAt: { gte: now } },
      }),
      prisma.shift_assignments.findMany({
        where: { ...ownApproved, startsAt: { gte: now } },
        select: shiftCardSelect,
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        take: LIST_LIMIT,
      }),
      prisma.shift_assignments.count({
        where: { memberProfileId, status: AssignmentStatus.requested },
      }),
      prisma.shift_assignments.findMany({
        where: { memberProfileId, status: AssignmentStatus.requested },
        select: shiftCardSelect,
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        take: LIST_LIMIT,
      }),
      prisma.shift_assignments.count({
        where: {
          ...ownApproved,
          endsAt: { lte: now },
          startsAt: { gte: range.gte, lt: range.lt },
        },
      }),
      workReportService.performanceMine({ from: query.from, to: query.to }),
      workReportService.listMine({
        page: 1,
        limit: LIST_LIMIT,
        from: query.from,
        to: query.to,
      }),
      walletService.mine(),
    ]);

    return {
      range: rangeLabel(query),
      overview: {
        upcomingApprovedCount,
        pendingRequestCount,
        completedShiftCount,
        performance,
      },
      upcomingShifts: upcomingShifts.map(toShiftCard),
      pendingRequests: pendingRequests.map(toShiftCard),
      recentReports: reports.data,
      wallet: {
        walletId: wallet.walletId,
        currency: "EUR",
        cachedBalanceCents: wallet.cachedBalanceCents,
        settlements: wallet.settlements.map((row) => ({
          id: row.id,
          amountCents: row.amountCents,
          status: row.status,
          method: row.method,
          externalReference: row.externalReference,
          notes: row.notes,
          postedAt: row.postedAt,
          voidedAt: row.voidedAt,
          createdAt: row.createdAt,
        })),
      },
    };
  },
};
