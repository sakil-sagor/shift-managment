import { getPaginationQuery } from "@/app/api/lib/pagination";
import { rethrowFinance, requireAdminId, setActor, writeAudit, type Tx } from "@/app/api/features/finance/access";
import { creditMemberShare, creditReportFunds, ensureFund, ensureWallet, reverseEntry } from "@/app/api/features/finance/posting";
import { allocateLargestRemainder, allocateReportCents, basisPointsFromAmounts } from "@/lib/finance-money";
import { addCalendarDays, formatMadrid, madridLocalToUtc } from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import { DistributionMethod, LedgerEntryType, WorkReportStatus } from "@/prisma/generated/enums";
import type { CalculatePeriodInput, CreateFinancialPeriodInput, FinancialPeriodListQuery } from "@/schema/financeSchema";
import { HTTPException } from "hono/http-exception";

const periodSelect = {
  id: true,
  glovoAccountId: true,
  startsAt: true,
  endsAt: true,
  status: true,
  distributionMethod: true,
  remainingPoolCents: true,
  totalApprovedMinutes: true,
  eligibleMemberCount: true,
  calculationSnapshot: true,
  postedAt: true,
  voidedAt: true,
  createdAt: true,
  updatedAt: true,
  glovoAccount: { select: { label: true } },
} as const;

type PeriodRow = Prisma.financial_periodsGetPayload<{ select: typeof periodSelect }>;

type WindowReport = Prisma.work_reportsGetPayload<{
  include: {
    shiftAssignment: {
      include: {
        memberProfile: { include: { user: { select: { name: true } } } };
        proxyWorker: { select: { id: true; displayName: true } };
      };
    };
  };
}>;

type MemberBucket = {
  memberProfileId: string;
  memberName: string;
  minutes: number;
  remainingCents: number;
};

type ProposedShare = {
  memberProfileId: string;
  memberName: string;
  amountCents: number;
  shareBps: number | null;
  approvedMinutes: number;
};

function inclusiveEndDate(endsAt: Date): string {
  return addCalendarDays(formatMadrid(endsAt).date, -1);
}

function toPeriod(row: PeriodRow) {
  return {
    id: row.id,
    glovoAccountId: row.glovoAccountId,
    glovoAccountLabel: row.glovoAccount.label,
    startDate: formatMadrid(row.startsAt).date,
    endDate: inclusiveEndDate(row.endsAt),
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status,
    distributionMethod: row.distributionMethod,
    remainingPoolCents: row.remainingPoolCents,
    totalApprovedMinutes: row.totalApprovedMinutes,
    eligibleMemberCount: row.eligibleMemberCount,
    calculationSnapshot: row.calculationSnapshot,
    postedAt: row.postedAt?.toISOString() ?? null,
    voidedAt: row.voidedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isMethod(value: string): value is "equal" | "hours" | "custom" {
  return value === "equal" || value === "hours" || value === "custom";
}

async function lockPeriod(tx: Tx, id: string): Promise<PeriodRow> {
  const locked = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM financial_periods WHERE id = ${id} FOR UPDATE
  `;

  if (!locked[0]) {
    throw new HTTPException(404, { message: "Financial period not found" });
  }

  const row = await tx.financial_periods.findUnique({ where: { id }, select: periodSelect });

  if (!row || !isMethod(row.distributionMethod)) {
    throw new HTTPException(404, { message: "Financial period not found" });
  }

  return row;
}

async function loadWindow(tx: Tx, period: PeriodRow): Promise<WindowReport[]> {
  const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`
    SELECT r.id, r.status::text AS status
    FROM work_reports r
    JOIN shift_assignments a ON a.id = r."shiftAssignmentId"
    WHERE a."glovoAccountId" = ${period.glovoAccountId}
      AND r."actualStartsAt" >= ${period.startsAt}
      AND r."actualStartsAt" < ${period.endsAt}
    ORDER BY r.id
    FOR UPDATE OF r
  `;
  const blocking = locked.filter((row) => row.status !== WorkReportStatus.accepted);

  if (blocking.length > 0) {
    throw new HTTPException(409, {
      message: "Accept submitted reports and resubmit rejected reports in this period before calculating.",
    });
  }

  if (locked.length === 0) {
    return [];
  }

  return tx.work_reports.findMany({
    where: { id: { in: locked.map((row) => row.id) } },
    include: {
      shiftAssignment: {
        include: {
          memberProfile: { include: { user: { select: { name: true } } } },
          proxyWorker: { select: { id: true, displayName: true } },
        },
      },
    },
    orderBy: { id: "asc" },
  });
}

function ruleFor(
  rules: Array<{ id: string; effectiveFrom: Date; rentalShareBps: number; reserveShareBps: number; maintenanceShareBps: number; remainingShareBps: number }>,
  actualStartsAt: Date,
) {
  return rules.find((rule) => rule.effectiveFrom.getTime() <= actualStartsAt.getTime()) ?? null;
}

function snapshotComplete(report: WindowReport): boolean {
  return (
    report.financialRuleId !== null &&
    report.rentalCents !== null &&
    report.reserveCents !== null &&
    report.maintenanceCents !== null &&
    report.remainingCents !== null
  );
}

function snapshotEmpty(report: WindowReport): boolean {
  return (
    report.financialRuleId === null &&
    report.rentalCents === null &&
    report.reserveCents === null &&
    report.maintenanceCents === null &&
    report.remainingCents === null
  );
}

async function fillSnapshots(tx: Tx, period: PeriodRow, reports: WindowReport[]) {
  const rules = await tx.financial_rules.findMany({
    where: { glovoAccountId: period.glovoAccountId },
    orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
  });

  for (const report of reports) {
    if (report.grossEarningsCents === null) {
      throw new HTTPException(409, {
        message: "An accepted report in this period is missing gross earnings.",
      });
    }

    if (report.financialPeriodId && report.financialPeriodId !== period.id) {
      throw new HTTPException(409, {
        message: "An accepted report in this period already belongs to another financial period.",
      });
    }

    if (report.financialPeriodId === period.id && snapshotComplete(report)) {
      continue;
    }

    if (!snapshotEmpty(report) && !snapshotComplete(report)) {
      throw new HTTPException(409, {
        message: "An accepted report has a partial financial snapshot.",
      });
    }

    if (snapshotComplete(report) && report.financialPeriodId === null) {
      const attached = await tx.work_reports.updateMany({
        where: { id: report.id, financialPeriodId: null, status: WorkReportStatus.accepted },
        data: { financialPeriodId: period.id },
      });

      if (attached.count !== 1) {
        throw new HTTPException(409, { message: "The financial snapshot could not be attached to this period." });
      }

      report.financialPeriodId = period.id;
      continue;
    }

    const rule = ruleFor(rules, report.actualStartsAt);

    if (!rule) {
      throw new HTTPException(409, {
        message: "No financial rule applies to this Glovo account on the report date.",
      });
    }

    const allocation = allocateReportCents(report.grossEarningsCents, rule);
    const updated = await tx.work_reports.updateMany({
      where: {
        id: report.id,
        status: WorkReportStatus.accepted,
        financialPeriodId: null,
        financialRuleId: null,
        rentalCents: null,
        reserveCents: null,
        maintenanceCents: null,
        remainingCents: null,
      },
      data: {
        financialPeriodId: period.id,
        financialRuleId: rule.id,
        ...allocation,
      },
    });

    if (updated.count !== 1) {
      throw new HTTPException(409, { message: "The financial snapshot was already written." });
    }

    Object.assign(report, allocation, { financialRuleId: rule.id, financialPeriodId: period.id });
  }
}

function bucketsFrom(reports: WindowReport[]): { eligible: MemberBucket[]; undistributedCents: number } {
  const grouped = new Map<string, MemberBucket>();
  let undistributedCents = 0;

  for (const report of reports) {
    const remaining = report.remainingCents ?? 0;
    const profile = report.shiftAssignment.memberProfile;

    if (!profile || profile.status !== "active") {
      undistributedCents += remaining;
      continue;
    }

    const current = grouped.get(profile.id) ?? {
      memberProfileId: profile.id,
      memberName: profile.user.name,
      minutes: 0,
      remainingCents: 0,
    };
    current.minutes += report.minutesWorked;
    current.remainingCents += remaining;
    grouped.set(profile.id, current);
  }

  return {
    eligible: [...grouped.values()].sort((left, right) =>
      left.memberProfileId < right.memberProfileId ? -1 : 1,
    ),
    undistributedCents,
  };
}

function proposeShares(
  method: "equal" | "hours" | "custom",
  eligible: MemberBucket[],
  distributableCents: number,
  custom: CalculatePeriodInput["allocations"],
): ProposedShare[] {
  if (distributableCents === 0) {
    if (custom && custom.some((row) => row.amountCents > 0)) {
      throw new HTTPException(400, { message: "Custom allocations must sum to the distributable amount." });
    }

    return [];
  }

  if (eligible.length === 0) {
    throw new HTTPException(409, {
      message: "No active member can receive the remaining profit for this period.",
    });
  }

  if (method === "custom") {
    if (!custom || custom.length === 0) {
      throw new HTTPException(400, { message: "Custom distribution needs an amount for each share." });
    }

    const seen = new Set<string>();
    let sum = 0;

    for (const row of custom) {
      if (seen.has(row.memberProfileId)) {
        throw new HTTPException(400, { message: "Each member can only be listed once." });
      }

      seen.add(row.memberProfileId);

      if (!eligible.some((member) => member.memberProfileId === row.memberProfileId)) {
        throw new HTTPException(400, { message: "Custom distribution includes a member who is not eligible." });
      }

      sum += row.amountCents;
    }

    if (sum !== distributableCents) {
      throw new HTTPException(400, { message: "Custom allocations must sum to the distributable amount." });
    }

    const amounts = new Map(custom.filter((row) => row.amountCents > 0).map((row) => [row.memberProfileId, BigInt(row.amountCents)]));
    const bps = basisPointsFromAmounts(amounts);

    return [...amounts.entries()].map(([memberProfileId, amount]) => {
      const member = eligible.find((row) => row.memberProfileId === memberProfileId);

      return {
        memberProfileId,
        memberName: member?.memberName ?? "",
        amountCents: Number(amount),
        shareBps: Number(bps.get(memberProfileId) ?? 0n),
        approvedMinutes: member?.minutes ?? 0,
      };
    });
  }

  if (custom && custom.length > 0) {
    throw new HTTPException(400, { message: "Only a custom distribution accepts member amounts." });
  }

  const weights = eligible.map((member) => ({
    id: member.memberProfileId,
    weight: method === "hours" ? BigInt(member.minutes) : 1n,
  }));
  const cents = allocateLargestRemainder(BigInt(distributableCents), weights);
  const bps = method === "equal" ? allocateLargestRemainder(10000n, weights) : null;

  return eligible
    .map((member) => ({
      memberProfileId: member.memberProfileId,
      memberName: member.memberName,
      amountCents: Number(cents.get(member.memberProfileId) ?? 0n),
      shareBps: bps ? Number(bps.get(member.memberProfileId) ?? 0n) : null,
      approvedMinutes: member.minutes,
    }))
    .filter((row) => row.amountCents > 0);
}

function reportView(report: WindowReport, persisted: boolean) {
  const assignment = report.shiftAssignment;

  return {
    id: report.id,
    persisted,
    shiftAssignmentId: report.shiftAssignmentId,
    memberProfileId: assignment.memberProfileId,
    memberName: assignment.memberProfile?.user.name ?? null,
    memberStatus: assignment.memberProfile?.status ?? null,
    proxyWorkerId: assignment.proxyWorkerId,
    proxyDisplayName: assignment.proxyWorker?.displayName ?? null,
    actualStartsAt: report.actualStartsAt.toISOString(),
    minutesWorked: report.minutesWorked,
    grossEarningsCents: report.grossEarningsCents,
    financialRuleId: report.financialRuleId,
    financialPeriodId: report.financialPeriodId,
    rentalCents: report.rentalCents,
    reserveCents: report.reserveCents,
    maintenanceCents: report.maintenanceCents,
    remainingCents: report.remainingCents,
  };
}

async function detail(id: string) {
  const period = await prisma.financial_periods.findUnique({ where: { id }, select: periodSelect });

  if (!period) {
    throw new HTTPException(404, { message: "Financial period not found" });
  }

  const reports = await prisma.work_reports.findMany({
    where: {
      OR: [
        { financialPeriodId: id },
        {
          financialPeriodId: null,
          status: WorkReportStatus.accepted,
          actualStartsAt: { gte: period.startsAt, lt: period.endsAt },
          shiftAssignment: { glovoAccountId: period.glovoAccountId },
        },
      ],
    },
    include: {
      shiftAssignment: {
        include: {
          memberProfile: { include: { user: { select: { name: true } } } },
          proxyWorker: { select: { id: true, displayName: true } },
        },
      },
    },
    orderBy: { actualStartsAt: "asc" },
  });
  const allocations = await prisma.financial_distribution_allocations.findMany({
    where: { financialPeriodId: id },
    include: { memberProfile: { include: { user: { select: { name: true } } } } },
    orderBy: { memberProfileId: "asc" },
  });
  const grossCents = reports.reduce((sum, report) => sum + (report.grossEarningsCents ?? 0), 0);
  const rentalCents = reports.reduce((sum, report) => sum + (report.rentalCents ?? 0), 0);
  const reserveCents = reports.reduce((sum, report) => sum + (report.reserveCents ?? 0), 0);
  const maintenanceCents = reports.reduce((sum, report) => sum + (report.maintenanceCents ?? 0), 0);
  const remainingCents = reports.reduce((sum, report) => sum + (report.remainingCents ?? 0), 0);
  const allocationCents = allocations.reduce((sum, row) => sum + row.amountCents, 0);

  return {
    ...toPeriod(period),
    reports: reports.map((report) => reportView(report, report.financialPeriodId === id)),
    allocations: allocations.map((row) => ({
      id: row.id,
      memberProfileId: row.memberProfileId,
      memberName: row.memberProfile.user.name,
      amountCents: row.amountCents,
      distributionMethod: row.distributionMethod,
      shareBps: row.shareBps,
      approvedMinutes: row.approvedMinutes,
    })),
    reconciliation: {
      grossCents,
      rentalCents,
      reserveCents,
      maintenanceCents,
      remainingCents,
      allocationCents,
      componentsMatchGross: reports.every((report) => {
        if (
          report.grossEarningsCents === null ||
          report.rentalCents === null ||
          report.reserveCents === null ||
          report.maintenanceCents === null ||
          report.remainingCents === null
        ) {
          return report.financialPeriodId !== id;
        }

        return (
          report.rentalCents + report.reserveCents + report.maintenanceCents + report.remainingCents ===
          report.grossEarningsCents
        );
      }),
      allocationsMatchPool: period.remainingPoolCents === null || allocationCents === period.remainingPoolCents,
    },
  };
}

export const financialPeriodService = {
  list: async (query: FinancialPeriodListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where = {
      ...(query.glovoAccountId ? { glovoAccountId: query.glovoAccountId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.financial_periods.findMany({
        where,
        select: periodSelect,
        skip,
        take,
        orderBy: [{ startsAt: "desc" }, { id: "desc" }],
      }),
      prisma.financial_periods.count({ where }),
    ]);

    return { data: rows.map(toPeriod), meta: { page, limit, total } };
  },

  get: async (id: string) => {
    await requireAdminId();
    return detail(id);
  },

  create: async (input: CreateFinancialPeriodInput) => {
    const actorUserId = await requireAdminId();

    if (input.startDate > input.endDate) {
      throw new HTTPException(400, { message: "The start date must be on or before the end date." });
    }

    const account = await prisma.glovo_accounts.findUnique({
      where: { id: input.glovoAccountId },
      select: { id: true },
    });

    if (!account) {
      throw new HTTPException(404, { message: "Glovo account not found" });
    }

    try {
      const createdId = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const created = await tx.financial_periods.create({
          data: {
            glovoAccountId: input.glovoAccountId,
            startsAt: madridLocalToUtc(input.startDate, "00:00"),
            endsAt: madridLocalToUtc(addCalendarDays(input.endDate, 1), "00:00"),
            distributionMethod: input.distributionMethod as DistributionMethod,
            createdByUserId: actorUserId,
          },
          select: { id: true },
        });
        await writeAudit(tx, {
          actorUserId,
          action: "financial_period.create",
          entityType: "financial_periods",
          entityId: created.id,
          after: {
            id: created.id,
            glovoAccountId: input.glovoAccountId,
            startDate: input.startDate,
            endDate: input.endDate,
            distributionMethod: input.distributionMethod,
          },
        });
        return created.id;
      });
      return detail(createdId);
    } catch (error) {
      rethrowFinance(error);
    }
  },

  calculate: async (id: string, input: CalculatePeriodInput) => {
    const actorUserId = await requireAdminId();

    try {
      await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const period = await lockPeriod(tx, id);

        if (period.status !== "open") {
          throw new HTTPException(409, { message: "Only an open financial period can be calculated." });
        }

        if (!isMethod(period.distributionMethod)) {
          throw new HTTPException(500, { message: "Internal server error" });
        }

        const reports = await loadWindow(tx, period);
        await fillSnapshots(tx, period, reports);
        const { eligible, undistributedCents } = bucketsFrom(reports);
        const distributableCents = eligible.reduce((sum, member) => sum + member.remainingCents, 0);
        const shares = proposeShares(period.distributionMethod, eligible, distributableCents, input.allocations);
        await tx.financial_distribution_allocations.deleteMany({ where: { financialPeriodId: id } });

        if (shares.length > 0) {
          await tx.financial_distribution_allocations.createMany({
            data: shares.map((share) => ({
              financialPeriodId: id,
              memberProfileId: share.memberProfileId,
              amountCents: share.amountCents,
              distributionMethod: period.distributionMethod,
              shareBps: share.shareBps,
              approvedMinutes: share.approvedMinutes,
              calculationSnapshot: {
                memberName: share.memberName,
                weight: period.distributionMethod === "hours" ? share.approvedMinutes : 1,
              },
            })),
          });
        }

        const updated = await tx.financial_periods.updateMany({
          where: { id, status: "open" },
          data: {
            status: "calculated",
            remainingPoolCents: distributableCents,
            totalApprovedMinutes: eligible.reduce((sum, member) => sum + member.minutes, 0),
            eligibleMemberCount: eligible.length,
            calculationSnapshot: {
              distributableCents,
              undistributedCents,
              reportIds: reports.map((report) => report.id),
            },
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "Only an open financial period can be calculated." });
        }

        await writeAudit(tx, {
          actorUserId,
          action: "financial_period.calculate",
          entityType: "financial_periods",
          entityId: id,
          after: {
            distributableCents,
            undistributedCents,
            allocationCount: shares.length,
          },
        });
      });
      return detail(id);
    } catch (error) {
      rethrowFinance(error);
    }
  },

  reopen: async (id: string) => {
    const actorUserId = await requireAdminId();

    try {
      await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const period = await lockPeriod(tx, id);

        if (period.status !== "calculated") {
          throw new HTTPException(409, { message: "Only a calculated period can be reopened." });
        }

        const updated = await tx.financial_periods.updateMany({
          where: { id, status: "calculated" },
          data: { status: "open" },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "Only a calculated period can be reopened." });
        }

        await writeAudit(tx, {
          actorUserId,
          action: "financial_period.reopen",
          entityType: "financial_periods",
          entityId: id,
          after: { status: "open" },
        });
      });
      return detail(id);
    } catch (error) {
      rethrowFinance(error);
    }
  },

  post: async (id: string) => {
    const actorUserId = await requireAdminId();

    try {
      await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const period = await lockPeriod(tx, id);

        if (period.status !== "calculated") {
          throw new HTTPException(409, { message: "Only a calculated period can be posted." });
        }

        const reports = await tx.work_reports.findMany({
          where: { financialPeriodId: id, status: WorkReportStatus.accepted },
        });
        const funds = {
          rental: await ensureFund(tx, period.glovoAccountId, "rental"),
          reserve: await ensureFund(tx, period.glovoAccountId, "reserve"),
          maintenance: await ensureFund(tx, period.glovoAccountId, "maintenance"),
          remaining: await ensureFund(tx, period.glovoAccountId, "remaining"),
        };

        for (const report of reports) {
          if (
            report.rentalCents === null ||
            report.reserveCents === null ||
            report.maintenanceCents === null ||
            report.remainingCents === null
          ) {
            throw new HTTPException(409, { message: "An included report is missing its financial snapshot." });
          }

          await creditReportFunds(tx, {
            glovoAccountId: period.glovoAccountId,
            workReportId: report.id,
            rentalCents: report.rentalCents,
            reserveCents: report.reserveCents,
            maintenanceCents: report.maintenanceCents,
            remainingCents: report.remainingCents,
            funds,
          });
        }

        const allocations = await tx.financial_distribution_allocations.findMany({
          where: { financialPeriodId: id },
        });

        for (const allocation of allocations) {
          const walletId = await ensureWallet(tx, allocation.memberProfileId);
          await creditMemberShare(tx, {
            remainingFundId: funds.remaining,
            walletId,
            distributionAllocationId: allocation.id,
            amountCents: allocation.amountCents,
          });
        }

        const postedAt = new Date();
        const updated = await tx.financial_periods.updateMany({
          where: { id, status: "calculated" },
          data: { status: "posted", postedAt },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "Only a calculated period can be posted." });
        }

        await writeAudit(tx, {
          actorUserId,
          action: "financial_period.post",
          entityType: "financial_periods",
          entityId: id,
          after: { status: "posted", postedAt: postedAt.toISOString() },
        });
      });
      return detail(id);
    } catch (error) {
      rethrowFinance(error);
    }
  },

  void: async (id: string) => {
    const actorUserId = await requireAdminId();

    try {
      await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const period = await lockPeriod(tx, id);

        if (period.status !== "posted") {
          throw new HTTPException(409, { message: "Only a posted period can be voided." });
        }

        const entries = await tx.ledger_entries.findMany({
          where: {
            reversesEntryId: null,
            entryType: {
              in: [
                LedgerEntryType.rental_allocation,
                LedgerEntryType.reserve_allocation,
                LedgerEntryType.maintenance_allocation,
                LedgerEntryType.remaining_allocation,
                LedgerEntryType.remaining_distribution_debit,
                LedgerEntryType.profit_distribution,
              ],
            },
            OR: [
              { workReport: { financialPeriodId: id } },
              { distributionAllocation: { financialPeriodId: id } },
            ],
          },
          orderBy: { id: "asc" },
        });
        const distributionFirst = new Set<string>([
          LedgerEntryType.remaining_distribution_debit,
          LedgerEntryType.profit_distribution,
        ]);

        for (const entryType of distributionFirst) {
          for (const entry of entries.filter((row) => row.entryType === entryType)) {
            await reverseEntry(tx, entry.id);
          }
        }

        for (const entry of entries) {
          if (!distributionFirst.has(entry.entryType)) {
            await reverseEntry(tx, entry.id);
          }
        }

        const voidedAt = new Date();
        const updated = await tx.financial_periods.updateMany({
          where: { id, status: "posted" },
          data: { status: "voided", voidedAt },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "Only a posted period can be voided." });
        }

        await writeAudit(tx, {
          actorUserId,
          action: "financial_period.void",
          entityType: "financial_periods",
          entityId: id,
          after: { status: "voided", voidedAt: voidedAt.toISOString(), reversedEntries: entries.length },
        });
      });
      return detail(id);
    } catch (error) {
      rethrowFinance(error);
    }
  },
};
