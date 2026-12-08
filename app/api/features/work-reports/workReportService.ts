import { getPaginationQuery } from "@/app/api/lib/pagination";
import { createProxyPaymentInTx } from "@/app/api/features/proxy-payments/proxyPaymentService";
import { getSession } from "@/lib/auth";
import {
  MadridTimeError,
  addCalendarDays,
  formatMadrid,
  isValidDateOnly,
  madridLocalToUtc,
} from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import {
  countedHoursFromRange,
  minutesWorkedFromRange,
} from "@/lib/work-hours";
import { Prisma } from "@/prisma/generated/client";
import {
  AssignmentStatus,
  ScheduleWeekStatus,
  ShiftStatus,
  WorkReportStatus,
} from "@/prisma/generated/enums";
import type {
  AdminReportListQuery,
  AdminWorkReport,
  AdminWorkReportDetail,
  CreateMemberWorkReportInput,
  CreateWorkReportInput,
  EligibleAssignment,
  MemberPerformanceQuery,
  MemberReportListQuery,
  MemberWorkReport,
  MemberWorkReportDetail,
  PerformanceQuery,
  PerformanceSummary,
  UpdateMemberWorkReportInput,
  UpdateWorkReportInput,
  WorkReportMeasures,
  WorkReportRevision,
  WorkReportStatusName,
} from "@/schema/workReportSchema";
import { HTTPException } from "hono/http-exception";

type Tx = Prisma.TransactionClient;

type MemberContext = {
  userId: string;
  profileId: string;
};

type LockedWeek = {
  id: string;
  status: "draft" | "published" | "closed";
};

type LockedShift = {
  id: string;
  scheduleWeekId: string;
  status: "scheduled" | "cancelled";
  startsAt: Date;
  endsAt: Date;
  glovoAccountId: string;
  glovoAccountLabel: string;
};

type LockedAssignment = {
  id: string;
  status: string;
  memberProfileId: string | null;
  proxyWorkerId: string | null;
  shiftId: string;
};

type ReportSnapshot = {
  id: string;
  shiftAssignmentId: string;
  shiftId: string;
  glovoAccountId: string;
  status: WorkReportStatusName;
  actualStartsAt: Date;
  actualEndsAt: Date;
  minutesWorked: number;
  completedOrders: number;
  cancelledOrders: number;
  grossEarningsCents: number | null;
  tipsCents: number | null;
  reportedExpenseCents: number | null;
  notes: string | null;
  reviewNote: string | null;
  submittedAt: Date | null;
  reviewedAt: Date | null;
};

type MeasureWrite = {
  actualStartsAt: Date;
  actualEndsAt: Date;
  minutesWorked: number;
  completedOrders: number;
  cancelledOrders: number;
  grossEarningsCents: number | null;
  tipsCents: number | null;
  reportedExpenseCents: number | null;
  notes: string | null;
};

const reportInclude = {
  shiftAssignment: {
    select: {
      id: true,
      memberProfileId: true,
      proxyWorkerId: true,
      hourlyRateCents: true,
      startsAt: true,
      endsAt: true,
      memberProfile: {
        select: {
          id: true,
          user: { select: { name: true } },
        },
      },
      proxyWorker: {
        select: { id: true, displayName: true },
      },
      shift: {
        select: {
          startsAt: true,
          endsAt: true,
          glovoAccount: { select: { label: true } },
        },
      },
    },
  },
} satisfies Prisma.work_reportsInclude;

const revisionSelect = {
  id: true,
  revisionNumber: true,
  actualStartsAt: true,
  actualEndsAt: true,
  minutesWorked: true,
  completedOrders: true,
  cancelledOrders: true,
  grossEarningsCents: true,
  tipsCents: true,
  reportedExpenseCents: true,
  status: true,
  notes: true,
  reviewNote: true,
  createdAt: true,
} satisfies Prisma.work_report_revisionsSelect;

type ReportRow = Prisma.work_reportsGetPayload<{ include: typeof reportInclude }>;
type RevisionRow = Prisma.work_report_revisionsGetPayload<{ select: typeof revisionSelect }>;

function isReportStatus(value: string): value is WorkReportStatusName {
  return (
    value === "draft" ||
    value === "submitted" ||
    value === "accepted" ||
    value === "rejected"
  );
}

function isWeekStatus(value: string): value is LockedWeek["status"] {
  return value === "draft" || value === "published" || value === "closed";
}

function isShiftStatus(value: string): value is LockedShift["status"] {
  return value === "scheduled" || value === "cancelled";
}

function asDate(value: Date | string | null): Date | null {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return value;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function cents(value: number | null | undefined): number | null {
  return value ?? null;
}

function cleanNotes(value: string | null | undefined): string | null {
  return value ?? null;
}

async function requireAdminId(): Promise<string> {
  const session = await getSession();

  if (!session?.user?.id) {
    throw new HTTPException(401, { message: "Unauthorized" });
  }

  if (session.user.role !== "admin") {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  return session.user.id;
}

async function requireMember(): Promise<MemberContext> {
  const session = await getSession();

  if (!session?.user?.id) {
    throw new HTTPException(401, { message: "Unauthorized" });
  }

  if (session.user.role === "admin") {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  if (session.user.role !== "member") {
    throw new HTTPException(404, { message: "Member profile not found" });
  }

  const profile = await prisma.member_profiles.findUnique({
    where: { userId: session.user.id },
    select: { id: true, status: true },
  });

  if (!profile || (profile.status !== "active" && profile.status !== "inactive")) {
    throw new HTTPException(404, { message: "Member profile not found" });
  }

  return { userId: session.user.id, profileId: profile.id };
}

function errorDetails(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return `${error.code} ${error.message}`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "";
}

function rethrowReportError(error: unknown): never {
  if (error instanceof HTTPException) {
    throw error;
  }

  const details = errorDetails(error);

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002" &&
    details.includes("shiftAssignmentId")
  ) {
    throw new HTTPException(409, {
      message: "This assignment already has a work report.",
    });
  }

  throw error;
}

function actualRange(from?: string, to?: string): { gte?: Date; lt?: Date } {
  if (from && !isValidDateOnly(from)) {
    throw new HTTPException(400, { message: "Enter a valid date." });
  }

  if (to && !isValidDateOnly(to)) {
    throw new HTTPException(400, { message: "Enter a valid date." });
  }

  if (from && to && from > to) {
    throw new HTTPException(400, {
      message: "The start date must be on or before the end date.",
    });
  }

  return {
    ...(from ? { gte: madridLocalToUtc(from, "00:00") } : {}),
    ...(to ? { lt: madridLocalToUtc(addCalendarDays(to, 1), "00:00") } : {}),
  };
}

function resolveActualTimes(date: string, startTime: string, endTime: string) {
  if (endTime <= startTime) {
    throw new HTTPException(400, {
      message:
        "End time must be after start time on the same Europe/Madrid date. 00:00 belongs to the next day.",
    });
  }

  try {
    const actualStartsAt = madridLocalToUtc(date, startTime);
    const actualEndsAt = madridLocalToUtc(date, endTime);
    const start = formatMadrid(actualStartsAt);
    const end = formatMadrid(actualEndsAt);

    if (start.date !== date || end.date !== date || actualEndsAt <= actualStartsAt) {
      throw new HTTPException(400, {
        message: "Actual times must stay on the assigned shift date.",
      });
    }

    return { actualStartsAt, actualEndsAt };
  } catch (error) {
    if (error instanceof HTTPException) {
      throw error;
    }

    if (error instanceof MadridTimeError) {
      throw new HTTPException(400, { message: error.message });
    }

    throw error;
  }
}

function measuresFrom(
  date: string,
  input: UpdateWorkReportInput,
): MeasureWrite {
  const { actualStartsAt, actualEndsAt } = resolveActualTimes(
    date,
    input.startTime,
    input.endTime,
  );
  const elapsed = Math.floor((actualEndsAt.getTime() - actualStartsAt.getTime()) / 60_000);

  if (input.minutesWorked > elapsed) {
    throw new HTTPException(400, {
      message: "Minutes worked cannot exceed the actual duration.",
    });
  }

  return {
    actualStartsAt,
    actualEndsAt,
    minutesWorked: input.minutesWorked,
    completedOrders: input.completedOrders,
    cancelledOrders: input.cancelledOrders,
    grossEarningsCents: cents(input.grossEarningsCents),
    tipsCents: cents(input.tipsCents),
    reportedExpenseCents: cents(input.reportedExpensesCents),
    notes: cleanNotes(input.notes),
  };
}

function measuresFromAssignment(
  startsAt: Date,
  endsAt: Date,
  input: UpdateMemberWorkReportInput,
): MeasureWrite {
  const minutesWorked = minutesWorkedFromRange(startsAt, endsAt);

  if (minutesWorked < 1) {
    throw new HTTPException(400, {
      message: "Counted working time must be at least one half hour.",
    });
  }

  return {
    actualStartsAt: startsAt,
    actualEndsAt: endsAt,
    minutesWorked,
    completedOrders: input.completedOrders,
    cancelledOrders: input.cancelledOrders,
    grossEarningsCents: cents(input.grossEarningsCents),
    tipsCents: null,
    reportedExpenseCents: null,
    notes: cleanNotes(input.notes),
  };
}

function shiftDate(startsAt: Date, endsAt: Date): string {
  const start = formatMadrid(startsAt);
  const end = formatMadrid(endsAt);

  if (start.date !== end.date) {
    throw new HTTPException(409, {
      message: "This shift crosses midnight and cannot have a work report.",
    });
  }

  return start.date;
}

function assertReportable(week: LockedWeek, shift: LockedShift) {
  if (week.status !== ScheduleWeekStatus.published && week.status !== ScheduleWeekStatus.closed) {
    throw new HTTPException(409, {
      message: "Work reports are available after the schedule is published.",
    });
  }

  if (shift.status !== ShiftStatus.scheduled) {
    throw new HTTPException(409, {
      message: "Cancelled shifts cannot have a work report.",
    });
  }

  if (shift.endsAt.getTime() >= Date.now()) {
    throw new HTTPException(409, {
      message: "A work report can be submitted after the scheduled shift ends.",
    });
  }
}

function scheduledTimes(startsAt: Date, endsAt: Date) {
  const start = formatMadrid(startsAt);
  const end = formatMadrid(endsAt);
  return {
    date: start.date,
    scheduledStartTime: start.time,
    scheduledEndTime: end.date === start.date ? end.time : end.time,
  };
}

function measureView(
  scheduledStart: Date,
  scheduledEnd: Date,
  actualStart: Date,
  actualEnd: Date,
  row: {
    minutesWorked: number;
    completedOrders: number;
    cancelledOrders: number;
    grossEarningsCents: number | null;
    tipsCents: number | null;
    reportedExpenseCents: number | null;
    notes: string | null;
  },
): WorkReportMeasures {
  const actual = formatMadrid(actualStart);
  const actualEndParts = formatMadrid(actualEnd);

  return {
    ...scheduledTimes(scheduledStart, scheduledEnd),
    actualStartTime: actual.time,
    actualEndTime: actualEndParts.time,
    minutesWorked: row.minutesWorked,
    completedOrders: row.completedOrders,
    cancelledOrders: row.cancelledOrders,
    grossEarningsCents: row.grossEarningsCents,
    tipsCents: row.tipsCents,
    reportedExpensesCents: row.reportedExpenseCents,
    notes: row.notes,
  };
}

function mapRevision(
  revision: RevisionRow,
  scheduledStart: Date,
  scheduledEnd: Date,
): WorkReportRevision {
  if (!isReportStatus(revision.status)) {
    throw new HTTPException(500, { message: "Internal server error" });
  }

  return {
    id: revision.id,
    revisionNumber: revision.revisionNumber,
    ...measureView(scheduledStart, scheduledEnd, revision.actualStartsAt, revision.actualEndsAt, revision),
    status: revision.status,
    reviewNote: revision.reviewNote,
    createdAt: revision.createdAt.toISOString(),
  };
}

function mapMember(row: ReportRow): MemberWorkReport {
  if (!isReportStatus(row.status)) {
    throw new HTTPException(500, { message: "Internal server error" });
  }

  const shift = row.shiftAssignment.shift;

  return {
    id: row.id,
    shiftAssignmentId: row.shiftAssignmentId,
    glovoAccountLabel: shift.glovoAccount.label,
    ...measureView(shift.startsAt, shift.endsAt, row.actualStartsAt, row.actualEndsAt, row),
    status: row.status,
    reviewNote: row.reviewNote,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  };
}

function mapAdmin(row: ReportRow): AdminWorkReport {
  const assignment = row.shiftAssignment;
  const kind = assignment.proxyWorkerId ? "proxy" : "member";

  return {
    ...mapMember(row),
    assigneeKind: kind,
    memberProfileId: assignment.memberProfileId,
    memberName: assignment.memberProfile?.user.name ?? null,
    proxyWorkerId: assignment.proxyWorkerId,
    proxyDisplayName: assignment.proxyWorker?.displayName ?? null,
    hourlyRateCents: assignment.hourlyRateCents,
  };
}

function auditPayload(row: ReportSnapshot): Prisma.InputJsonObject {
  return {
    id: row.id,
    shiftAssignmentId: row.shiftAssignmentId,
    shiftId: row.shiftId,
    glovoAccountId: row.glovoAccountId,
    status: row.status,
    actualStartsAt: row.actualStartsAt.toISOString(),
    actualEndsAt: row.actualEndsAt.toISOString(),
    minutesWorked: row.minutesWorked,
    completedOrders: row.completedOrders,
    cancelledOrders: row.cancelledOrders,
    grossEarningsCents: row.grossEarningsCents,
    tipsCents: row.tipsCents,
    reportedExpenseCents: row.reportedExpenseCents,
    notes: row.notes,
    reviewNote: row.reviewNote,
  };
}

async function writeAudit(
  tx: Tx,
  input: {
    actorUserId: string;
    action: string;
    entityId: string;
    before?: Prisma.InputJsonObject;
    after: Prisma.InputJsonObject;
  },
) {
  await tx.audit_logs.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: "work_reports",
      entityId: input.entityId,
      ...(input.before ? { before: input.before } : {}),
      after: input.after,
    },
  });
}

async function setActor(tx: Tx, actorUserId: string) {
  await tx.$executeRaw`SELECT set_config('app.user_id', ${actorUserId}, true)`;
}

async function lockWeek(tx: Tx, id: string): Promise<LockedWeek> {
  const rows = await tx.$queryRaw<Array<{ id: string; status: string }>>`
    SELECT id, status::text AS status
    FROM schedule_weeks
    WHERE id = ${id}
    FOR UPDATE
  `;
  const row = rows[0];

  if (!row || !isWeekStatus(row.status)) {
    throw new HTTPException(404, { message: "Schedule not found" });
  }

  return { id: row.id, status: row.status };
}

async function lockShift(tx: Tx, id: string): Promise<LockedShift> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      scheduleWeekId: string;
      status: string;
      startsAt: Date | string;
      endsAt: Date | string;
      glovoAccountId: string;
      glovoAccountLabel: string;
    }>
  >`
    SELECT
      s.id,
      s."scheduleWeekId",
      s.status::text AS status,
      s."startsAt",
      s."endsAt",
      s."glovoAccountId",
      g.label AS "glovoAccountLabel"
    FROM shifts s
    JOIN glovo_accounts g ON g.id = s."glovoAccountId"
    WHERE s.id = ${id}
    FOR UPDATE OF s
  `;
  const row = rows[0];
  const startsAt = row ? asDate(row.startsAt) : null;
  const endsAt = row ? asDate(row.endsAt) : null;

  if (!row || !isShiftStatus(row.status) || !startsAt || !endsAt) {
    throw new HTTPException(404, { message: "Shift not found" });
  }

  return {
    id: row.id,
    scheduleWeekId: row.scheduleWeekId,
    status: row.status,
    startsAt,
    endsAt,
    glovoAccountId: row.glovoAccountId,
    glovoAccountLabel: row.glovoAccountLabel,
  };
}

async function lockAssignment(tx: Tx, id: string): Promise<LockedAssignment> {
  const rows = await tx.$queryRaw<LockedAssignment[]>`
    SELECT
      id,
      status::text AS status,
      "memberProfileId",
      "proxyWorkerId",
      "shiftId"
    FROM shift_assignments
    WHERE id = ${id}
    FOR UPDATE
  `;
  const row = rows[0];

  if (!row) {
    throw new HTTPException(404, { message: "Assignment not found" });
  }

  return row;
}

async function lockReport(tx: Tx, id: string): Promise<ReportSnapshot> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      shiftAssignmentId: string;
      shiftId: string;
      glovoAccountId: string;
      status: string;
      actualStartsAt: Date | string;
      actualEndsAt: Date | string;
      minutesWorked: number;
      completedOrders: number;
      cancelledOrders: number;
      grossEarningsCents: number | null;
      tipsCents: number | null;
      reportedExpenseCents: number | null;
      notes: string | null;
      reviewNote: string | null;
      submittedAt: Date | string | null;
      reviewedAt: Date | string | null;
    }>
  >`
    SELECT
      wr.id,
      wr."shiftAssignmentId",
      a."shiftId" AS "shiftId",
      s."glovoAccountId" AS "glovoAccountId",
      wr.status::text AS status,
      wr."actualStartsAt",
      wr."actualEndsAt",
      wr."minutesWorked",
      wr."completedOrders",
      wr."cancelledOrders",
      wr."grossEarningsCents",
      wr."tipsCents",
      wr."reportedExpenseCents",
      wr.notes,
      wr."reviewNote",
      wr."submittedAt",
      wr."reviewedAt"
    FROM work_reports wr
    JOIN shift_assignments a ON a.id = wr."shiftAssignmentId"
    JOIN shifts s ON s.id = a."shiftId"
    WHERE wr.id = ${id}
    FOR UPDATE OF wr
  `;
  const row = rows[0];
  const actualStartsAt = row ? asDate(row.actualStartsAt) : null;
  const actualEndsAt = row ? asDate(row.actualEndsAt) : null;
  const submittedAt = row?.submittedAt ? asDate(row.submittedAt) : null;
  const reviewedAt = row ? asDate(row.reviewedAt) : null;

  if (!row || !isReportStatus(row.status) || !actualStartsAt || !actualEndsAt) {
    throw new HTTPException(404, { message: "Work report not found" });
  }

  if (row.status !== "draft" && !submittedAt) {
    throw new HTTPException(404, { message: "Work report not found" });
  }

  return {
    ...row,
    status: row.status,
    actualStartsAt,
    actualEndsAt,
    submittedAt,
    reviewedAt,
  };
}

async function openAssignment(tx: Tx, assignmentId: string) {
  const pointer = await tx.shift_assignments.findUnique({
    where: { id: assignmentId },
    select: { id: true, shift: { select: { id: true, scheduleWeekId: true } } },
  });

  if (!pointer) {
    throw new HTTPException(404, { message: "Assignment not found" });
  }

  const week = await lockWeek(tx, pointer.shift.scheduleWeekId);
  const shift = await lockShift(tx, pointer.shift.id);

  if (shift.scheduleWeekId !== week.id) {
    throw new HTTPException(404, { message: "Shift not found" });
  }

  const assignment = await lockAssignment(tx, assignmentId);

  if (assignment.shiftId !== shift.id) {
    throw new HTTPException(404, { message: "Assignment not found" });
  }

  return { week, shift, assignment };
}

function assertApproved(assignment: LockedAssignment) {
  if (assignment.status !== AssignmentStatus.approved) {
    throw new HTTPException(409, {
      message: "Only an approved assignment can have a work report.",
    });
  }
}

function assertMemberOwner(assignment: LockedAssignment, profileId: string) {
  if (assignment.memberProfileId !== profileId) {
    throw new HTTPException(404, { message: "Assignment not found" });
  }
}

function assertProxyAssignment(assignment: LockedAssignment) {
  if (!assignment.proxyWorkerId || assignment.memberProfileId) {
    throw new HTTPException(409, {
      message: "Proxy reports are entered by an admin on the proxy assignment.",
    });
  }
}

async function loadMemberReport(id: string, profileId: string): Promise<ReportRow> {
  const row = await prisma.work_reports.findFirst({
    where: { id, shiftAssignment: { memberProfileId: profileId } },
    include: reportInclude,
  });

  if (!row) {
    throw new HTTPException(404, { message: "Work report not found" });
  }

  return row;
}

async function loadAnyReport(id: string): Promise<ReportRow> {
  const row = await prisma.work_reports.findUnique({
    where: { id },
    include: reportInclude,
  });

  if (!row) {
    throw new HTTPException(404, { message: "Work report not found" });
  }

  return row;
}

function dateFilter(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  const range = actualRange(from, to);

  if (!range.gte && !range.lt) {
    return undefined;
  }

  return range;
}

function performanceSummary(row: {
  totalMinutes: number;
  completedOrders: number;
  cancelledOrders: number;
  grossEarningsCents: number;
  reportsMissingGross: number;
}): PerformanceSummary {
  const totalMinutes = Number(row.totalMinutes);
  const completedOrders = Number(row.completedOrders);
  const cancelledOrders = Number(row.cancelledOrders);
  const orderTotal = completedOrders + cancelledOrders;

  return {
    totalMinutes,
    totalHours: totalMinutes / 60,
    completedOrders,
    cancelledOrders,
    grossEarningsCents: Number(row.grossEarningsCents),
    reportsMissingGross: Number(row.reportsMissingGross),
    averageOrdersPerHour:
      totalMinutes === 0 ? null : (completedOrders * 60) / totalMinutes,
    cancellationRate: orderTotal === 0 ? null : cancelledOrders / orderTotal,
  };
}

async function aggregatePerformance(filter: {
  memberProfileId?: string;
  proxyWorkerId?: string;
  glovoAccountId?: string;
  from?: string;
  to?: string;
}): Promise<PerformanceSummary> {
  const range = actualRange(filter.from, filter.to);
  const parts: Prisma.Sql[] = [Prisma.sql`r.status = 'accepted'::"WorkReportStatus"`];

  if (filter.memberProfileId) {
    parts.push(Prisma.sql`a."memberProfileId" = ${filter.memberProfileId}`);
  }

  if (filter.proxyWorkerId) {
    parts.push(Prisma.sql`a."proxyWorkerId" = ${filter.proxyWorkerId}`);
  }

  if (filter.glovoAccountId) {
    parts.push(Prisma.sql`a."glovoAccountId" = ${filter.glovoAccountId}`);
  }

  if (range.gte) {
    parts.push(Prisma.sql`r."actualStartsAt" >= ${range.gte}`);
  }

  if (range.lt) {
    parts.push(Prisma.sql`r."actualStartsAt" < ${range.lt}`);
  }

  const rows = await prisma.$queryRaw<
    Array<{
      totalMinutes: number;
      completedOrders: number;
      cancelledOrders: number;
      grossEarningsCents: number;
      reportsMissingGross: number;
    }>
  >`
    SELECT
      COALESCE(SUM(r."minutesWorked"), 0)::int AS "totalMinutes",
      COALESCE(SUM(r."completedOrders"), 0)::int AS "completedOrders",
      COALESCE(SUM(r."cancelledOrders"), 0)::int AS "cancelledOrders",
      COALESCE(SUM(r."grossEarningsCents") FILTER (WHERE r."grossEarningsCents" IS NOT NULL), 0)::int AS "grossEarningsCents",
      COUNT(*) FILTER (WHERE r."grossEarningsCents" IS NULL)::int AS "reportsMissingGross"
    FROM work_reports r
    JOIN shift_assignments a ON a.id = r."shiftAssignmentId"
    WHERE ${Prisma.join(parts, " AND ")}
  `;
  const row = rows[0];

  if (!row) {
    return performanceSummary({
      totalMinutes: 0,
      completedOrders: 0,
      cancelledOrders: 0,
      grossEarningsCents: 0,
      reportsMissingGross: 0,
    });
  }

  return performanceSummary(row);
}

export async function ensureProxyDraftInTx(
  tx: Tx,
  assignmentId: string,
): Promise<string | null> {
  const assignment = await tx.shift_assignments.findUnique({
    where: { id: assignmentId },
    select: {
      id: true,
      status: true,
      proxyWorkerId: true,
      memberProfileId: true,
      startsAt: true,
      endsAt: true,
      workReport: { select: { id: true } },
    },
  });

  if (!assignment) {
    return null;
  }

  if (
    assignment.status !== AssignmentStatus.approved ||
    !assignment.proxyWorkerId ||
    assignment.memberProfileId
  ) {
    return null;
  }

  if (assignment.workReport) {
    return assignment.workReport.id;
  }

  const start = formatMadrid(assignment.startsAt);
  const end = formatMadrid(assignment.endsAt);

  if (start.date !== end.date) {
    return null;
  }

  const minutesWorked = Math.max(
    1,
    Math.floor(
      (assignment.endsAt.getTime() - assignment.startsAt.getTime()) / 60_000,
    ),
  );

  const created = await tx.work_reports.create({
    data: {
      shiftAssignmentId: assignment.id,
      actualStartsAt: assignment.startsAt,
      actualEndsAt: assignment.endsAt,
      minutesWorked,
      completedOrders: 0,
      cancelledOrders: 0,
      status: WorkReportStatus.draft,
      submittedAt: null,
    },
    select: { id: true },
  });

  return created.id;
}

export async function deleteProxyDraftInTx(
  tx: Tx,
  assignmentId: string,
): Promise<boolean> {
  const report = await tx.work_reports.findUnique({
    where: { shiftAssignmentId: assignmentId },
    select: { id: true, status: true },
  });

  if (!report) {
    return false;
  }

  if (report.status !== WorkReportStatus.draft) {
    return false;
  }

  await tx.work_report_revisions.deleteMany({
    where: { workReportId: report.id },
  });
  await tx.work_reports.delete({ where: { id: report.id } });
  return true;
}

export const workReportService = {
  listMine: async (query: MemberReportListQuery) => {
    const member = await requireMember();
    const { skip, take, page, limit } = getPaginationQuery({
      page: query.page,
      limit: query.limit,
    });
    const actualStartsAt = dateFilter(query.from, query.to);
    const where: Prisma.work_reportsWhereInput = {
      shiftAssignment: { memberProfileId: member.profileId },
      ...(query.status ? { status: query.status } : {}),
      ...(actualStartsAt ? { actualStartsAt } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.work_reports.findMany({
        where,
        include: reportInclude,
        skip,
        take,
        orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
      }),
      prisma.work_reports.count({ where }),
    ]);

    return { data: rows.map(mapMember), meta: { page, limit, total } };
  },

  listEligible: async () => {
    const member = await requireMember();
    const rows = await prisma.shift_assignments.findMany({
      where: {
        memberProfileId: member.profileId,
        status: AssignmentStatus.approved,
        endsAt: { lt: new Date() },
        shift: {
          status: ShiftStatus.scheduled,
          scheduleWeek: {
            status: { in: [ScheduleWeekStatus.published, ScheduleWeekStatus.closed] },
          },
        },
        OR: [
          { workReport: { is: null } },
          { workReport: { is: { status: WorkReportStatus.rejected } } },
        ],
      },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        shift: { select: { glovoAccount: { select: { label: true } } } },
        workReport: { select: { id: true, status: true } },
      },
      orderBy: [{ endsAt: "desc" }, { id: "desc" }],
    });
    const data: EligibleAssignment[] = [];

    for (const row of rows) {
      const start = formatMadrid(row.startsAt);
      const end = formatMadrid(row.endsAt);

      if (start.date !== end.date) {
        continue;
      }

      const reportStatus = row.workReport && isReportStatus(row.workReport.status)
        ? row.workReport.status
        : null;

      data.push({
        shiftAssignmentId: row.id,
        date: start.date,
        startTime: start.time,
        endTime: end.time,
        countedHours: countedHoursFromRange(row.startsAt, row.endsAt),
        glovoAccountLabel: row.shift.glovoAccount.label,
        reportId: reportStatus === "rejected" ? row.workReport?.id ?? null : null,
        reportStatus: reportStatus === "rejected" ? "rejected" : null,
      });
    }

    return {
      data,
      meta: { page: 1, limit: Math.max(data.length, 1), total: data.length },
    };
  },

  getMine: async (id: string): Promise<MemberWorkReportDetail> => {
    const member = await requireMember();
    const row = await loadMemberReport(id, member.profileId);
    const revisions = await prisma.work_report_revisions.findMany({
      where: { workReportId: row.id },
      select: revisionSelect,
      orderBy: { revisionNumber: "asc" },
    });
    const shift = row.shiftAssignment.shift;

    return {
      ...mapMember(row),
      revisions: revisions.map((revision) =>
        mapRevision(revision, shift.startsAt, shift.endsAt),
      ),
    };
  },

  createMine: async (input: CreateMemberWorkReportInput) => {
    const member = await requireMember();

    try {
      const createdId = await prisma.$transaction(async (tx) => {
        await setActor(tx, member.userId);
        const loaded = await openAssignment(tx, input.shiftAssignmentId);
        assertMemberOwner(loaded.assignment, member.profileId);
        assertApproved(loaded.assignment);
        assertReportable(loaded.week, loaded.shift);
        shiftDate(loaded.shift.startsAt, loaded.shift.endsAt);
        const existing = await tx.work_reports.findUnique({
          where: { shiftAssignmentId: loaded.assignment.id },
          select: { id: true },
        });

        if (existing) {
          throw new HTTPException(409, {
            message: "This assignment already has a work report.",
          });
        }

        const measures = measuresFromAssignment(
          loaded.shift.startsAt,
          loaded.shift.endsAt,
          input,
        );
        const created = await tx.work_reports.create({
          data: {
            shiftAssignment: { connect: { id: loaded.assignment.id } },
            ...measures,
            status: WorkReportStatus.submitted,
            submittedAt: new Date(),
          },
          select: { id: true },
        });
        const snapshot = await lockReport(tx, created.id);
        await writeAudit(tx, {
          actorUserId: member.userId,
          action: "work_report.submit",
          entityId: created.id,
          after: auditPayload(snapshot),
        });
        return created.id;
      });

      return mapMember(await loadMemberReport(createdId, member.profileId));
    } catch (error) {
      rethrowReportError(error);
    }
  },

  updateMine: async (id: string, input: UpdateMemberWorkReportInput) => {
    const member = await requireMember();

    try {
      const updatedId = await prisma.$transaction(async (tx) => {
        await setActor(tx, member.userId);
        const pointer = await tx.work_reports.findUnique({
          where: { id },
          select: { shiftAssignmentId: true },
        });

        if (!pointer) {
          throw new HTTPException(404, { message: "Work report not found" });
        }

        const loaded = await openAssignment(tx, pointer.shiftAssignmentId);
        assertMemberOwner(loaded.assignment, member.profileId);
        assertApproved(loaded.assignment);
        assertReportable(loaded.week, loaded.shift);
        const current = await lockReport(tx, id);

        if (current.shiftAssignmentId !== loaded.assignment.id) {
          throw new HTTPException(404, { message: "Work report not found" });
        }

        if (current.status === "accepted") {
          throw new HTTPException(409, { message: "Accepted reports cannot be changed." });
        }

        if (current.status !== "submitted" && current.status !== "rejected") {
          throw new HTTPException(409, { message: "This report can no longer be edited." });
        }

        shiftDate(loaded.shift.startsAt, loaded.shift.endsAt);
        const measures = measuresFromAssignment(
          loaded.shift.startsAt,
          loaded.shift.endsAt,
          input,
        );
        const resubmit = current.status === "rejected";
        const updated = await tx.work_reports.updateMany({
          where: {
            id: current.id,
            status: resubmit ? WorkReportStatus.rejected : WorkReportStatus.submitted,
          },
          data: {
            ...measures,
            ...(resubmit
              ? {
                  status: WorkReportStatus.submitted,
                  reviewNote: null,
                  reviewedAt: null,
                  reviewedByUserId: null,
                  submittedAt: new Date(),
                }
              : {}),
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "This report can no longer be edited." });
        }

        const snapshot = await lockReport(tx, current.id);
        await writeAudit(tx, {
          actorUserId: member.userId,
          action: resubmit ? "work_report.resubmit" : "work_report.update",
          entityId: current.id,
          before: auditPayload(current),
          after: auditPayload(snapshot),
        });
        return current.id;
      });

      return mapMember(await loadMemberReport(updatedId, member.profileId));
    } catch (error) {
      rethrowReportError(error);
    }
  },

  performanceMine: async (query: MemberPerformanceQuery) => {
    const member = await requireMember();
    return aggregatePerformance({
      memberProfileId: member.profileId,
      glovoAccountId: query.glovoAccountId,
      from: query.from,
      to: query.to,
    });
  },

  list: async (query: AdminReportListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery({
      page: query.page,
      limit: query.limit,
    });
    const actualStartsAt = dateFilter(query.from, query.to);
    const search = query.search?.trim();
    const where: Prisma.work_reportsWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(actualStartsAt ? { actualStartsAt } : {}),
      shiftAssignment: {
        ...(query.memberProfileId ? { memberProfileId: query.memberProfileId } : {}),
        ...(query.proxyWorkerId ? { proxyWorkerId: query.proxyWorkerId } : {}),
        ...(query.glovoAccountId ? { glovoAccountId: query.glovoAccountId } : {}),
        ...(search
          ? {
              OR: [
                {
                  memberProfile: {
                    user: { name: { contains: search, mode: "insensitive" } },
                  },
                },
                {
                  proxyWorker: {
                    displayName: { contains: search, mode: "insensitive" },
                  },
                },
              ],
            }
          : {}),
      },
    };
    const [rows, total] = await prisma.$transaction([
      prisma.work_reports.findMany({
        where,
        include: reportInclude,
        skip,
        take,
        orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
      }),
      prisma.work_reports.count({ where }),
    ]);

    return { data: rows.map(mapAdmin), meta: { page, limit, total } };
  },

  get: async (id: string): Promise<AdminWorkReportDetail> => {
    await requireAdminId();
    const row = await loadAnyReport(id);
    const revisions = await prisma.work_report_revisions.findMany({
      where: { workReportId: row.id },
      select: revisionSelect,
      orderBy: { revisionNumber: "asc" },
    });
    const shift = row.shiftAssignment.shift;

    return {
      ...mapAdmin(row),
      revisions: revisions.map((revision) =>
        mapRevision(revision, shift.startsAt, shift.endsAt),
      ),
    };
  },

  updateProxy: async (id: string, input: UpdateWorkReportInput) => {
    const actorUserId = await requireAdminId();

    try {
      const updatedId = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const pointer = await tx.work_reports.findUnique({
          where: { id },
          select: { shiftAssignmentId: true },
        });

        if (!pointer) {
          throw new HTTPException(404, { message: "Work report not found" });
        }

        const loaded = await openAssignment(tx, pointer.shiftAssignmentId);
        assertProxyAssignment(loaded.assignment);
        assertApproved(loaded.assignment);
        const current = await lockReport(tx, id);

        if (current.status === "accepted") {
          throw new HTTPException(409, { message: "Accepted reports cannot be changed." });
        }

        if (
          current.status !== "draft" &&
          current.status !== "submitted" &&
          current.status !== "rejected"
        ) {
          throw new HTTPException(409, { message: "This report can no longer be edited." });
        }

        if (current.status !== "draft") {
          assertReportable(loaded.week, loaded.shift);
        }

        const date = shiftDate(loaded.shift.startsAt, loaded.shift.endsAt);
        const measures = measuresFrom(date, input);
        const resubmit = current.status === "rejected";
        const updated = await tx.work_reports.updateMany({
          where: {
            id: current.id,
            status:
              current.status === "draft"
                ? WorkReportStatus.draft
                : resubmit
                  ? WorkReportStatus.rejected
                  : WorkReportStatus.submitted,
          },
          data: {
            ...measures,
            ...(resubmit
              ? {
                  status: WorkReportStatus.submitted,
                  reviewNote: null,
                  reviewedAt: null,
                  reviewedByUserId: null,
                  submittedAt: new Date(),
                }
              : {}),
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "This report can no longer be edited." });
        }

        const snapshot = await lockReport(tx, current.id);
        await writeAudit(tx, {
          actorUserId,
          action: resubmit
            ? "work_report.resubmit"
            : current.status === "draft"
              ? "work_report.draft_update"
              : "work_report.update",
          entityId: current.id,
          before: auditPayload(current),
          after: auditPayload(snapshot),
        });
        return current.id;
      });

      return mapAdmin(await loadAnyReport(updatedId));
    } catch (error) {
      rethrowReportError(error);
    }
  },

  submitProxy: async (id: string, input: UpdateWorkReportInput) => {
    const actorUserId = await requireAdminId();

    try {
      const updatedId = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const pointer = await tx.work_reports.findUnique({
          where: { id },
          select: { shiftAssignmentId: true },
        });

        if (!pointer) {
          throw new HTTPException(404, { message: "Work report not found" });
        }

        const loaded = await openAssignment(tx, pointer.shiftAssignmentId);
        assertProxyAssignment(loaded.assignment);
        assertApproved(loaded.assignment);
        assertReportable(loaded.week, loaded.shift);
        const current = await lockReport(tx, id);

        if (current.status !== "draft") {
          throw new HTTPException(409, {
            message: "Only a draft proxy report can be submitted.",
          });
        }

        const date = shiftDate(loaded.shift.startsAt, loaded.shift.endsAt);
        const measures = measuresFrom(date, input);
        const submittedAt = new Date();
        const updated = await tx.work_reports.updateMany({
          where: { id: current.id, status: WorkReportStatus.draft },
          data: {
            ...measures,
            status: WorkReportStatus.submitted,
            submittedAt,
            reviewNote: null,
            reviewedAt: null,
            reviewedByUserId: null,
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, {
            message: "Only a draft proxy report can be submitted.",
          });
        }

        const snapshot = await lockReport(tx, current.id);
        await writeAudit(tx, {
          actorUserId,
          action: "work_report.submit",
          entityId: current.id,
          before: auditPayload(current),
          after: auditPayload(snapshot),
        });
        return current.id;
      });

      return mapAdmin(await loadAnyReport(updatedId));
    } catch (error) {
      rethrowReportError(error);
    }
  },

  accept: async (id: string) => {
    const actorUserId = await requireAdminId();

    try {
      const updatedId = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const pointer = await tx.work_reports.findUnique({
          where: { id },
          select: { shiftAssignmentId: true },
        });

        if (!pointer) {
          throw new HTTPException(404, { message: "Work report not found" });
        }

        await openAssignment(tx, pointer.shiftAssignmentId);
        const current = await lockReport(tx, id);

        if (current.status !== "submitted") {
          throw new HTTPException(409, {
            message: "Only a submitted report can be accepted.",
          });
        }

        const reviewedAt = new Date();
        const updated = await tx.work_reports.updateMany({
          where: { id: current.id, status: WorkReportStatus.submitted },
          data: {
            status: WorkReportStatus.accepted,
            reviewedAt,
            reviewedByUserId: actorUserId,
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, {
            message: "Only a submitted report can be accepted.",
          });
        }

        const snapshot = await lockReport(tx, current.id);
        await writeAudit(tx, {
          actorUserId,
          action: "work_report.accept",
          entityId: current.id,
          before: auditPayload(current),
          after: auditPayload(snapshot),
        });

        const assignment = await tx.shift_assignments.findUnique({
          where: { id: current.shiftAssignmentId },
          select: {
            proxyWorkerId: true,
            memberProfileId: true,
            hourlyRateCents: true,
          },
        });

        if (assignment?.proxyWorkerId && !assignment.memberProfileId) {
          await createProxyPaymentInTx(tx, {
            workReportId: current.id,
            actorUserId,
          });
        }

        return current.id;
      });

      return mapAdmin(await loadAnyReport(updatedId));
    } catch (error) {
      rethrowReportError(error);
    }
  },

  reject: async (id: string, reviewNote: string) => {
    const actorUserId = await requireAdminId();

    try {
      const updatedId = await prisma.$transaction(async (tx) => {
        await setActor(tx, actorUserId);
        const pointer = await tx.work_reports.findUnique({
          where: { id },
          select: { shiftAssignmentId: true },
        });

        if (!pointer) {
          throw new HTTPException(404, { message: "Work report not found" });
        }

        await openAssignment(tx, pointer.shiftAssignmentId);
        const current = await lockReport(tx, id);

        if (current.status !== "submitted") {
          throw new HTTPException(409, {
            message: "Only a submitted report can be rejected.",
          });
        }

        const reviewedAt = new Date();
        const updated = await tx.work_reports.updateMany({
          where: { id: current.id, status: WorkReportStatus.submitted },
          data: {
            status: WorkReportStatus.rejected,
            reviewNote,
            reviewedAt,
            reviewedByUserId: actorUserId,
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, {
            message: "Only a submitted report can be rejected.",
          });
        }

        const snapshot = await lockReport(tx, current.id);
        await writeAudit(tx, {
          actorUserId,
          action: "work_report.reject",
          entityId: current.id,
          before: auditPayload(current),
          after: auditPayload(snapshot),
        });
        return current.id;
      });

      return mapAdmin(await loadAnyReport(updatedId));
    } catch (error) {
      rethrowReportError(error);
    }
  },

  performance: async (query: PerformanceQuery) => {
    await requireAdminId();

    if (query.memberProfileId && query.proxyWorkerId) {
      throw new HTTPException(400, {
        message: "Filter performance by a member or a proxy worker, not both.",
      });
    }

    return aggregatePerformance(query);
  },
};
