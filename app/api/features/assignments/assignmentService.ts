import { getPaginationQuery } from "@/app/api/lib/pagination";
import { createProxyPaymentInTx } from "@/app/api/features/proxy-payments/proxyPaymentService";
import {
  deleteProxyDraftInTx,
  ensureProxyDraftInTx,
} from "@/app/api/features/work-reports/workReportService";
import { getSession } from "@/lib/auth";
import {
  decryptGlovoPassword,
  GlovoCredentialDecryptError,
  GlovoCredentialKeyError,
} from "@/lib/glovo-credentials";
import {
  addCalendarDays,
  dateOnlyToUtcDate,
  formatMadrid,
  formatUtcDateOnly,
  isValidDateOnly,
} from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import {
  AssignmentStatus,
  ScheduleWeekStatus,
  ShiftStatus,
  type AssignmentStatus as AssignmentStatusName,
  type MemberStatus,
} from "@/prisma/generated/enums";
import type {
  ActiveStatus,
  AdminAssignment,
  AssignBody,
  AssigneeKind,
  AssignmentListQuery,
  AssignmentSummaryShift,
  DecisionBody,
  GlovoPassReveal,
  MemberAssignment,
  MemberAssignmentListQuery,
  MemberAssignmentReportStatus,
  MemberShift,
  MemberWeekDetail,
  MemberWeekListQuery,
  MemberWeekSummary,
  SetProxyRateInput,
  ShiftAvailability,
} from "@/schema/assignmentSchema";
import { HTTPException } from "hono/http-exception";

const AUTO_REJECT_NOTE = "Another worker was approved for this shift";

const assignmentInclude = {
  shift: {
    select: {
      id: true,
      scheduleWeekId: true,
      startsAt: true,
      endsAt: true,
      scheduleWeek: {
        select: {
          weekStart: true,
          status: true,
        },
      },
      glovoAccount: {
        select: {
          label: true,
        },
      },
    },
  },
  memberProfile: {
    select: {
      id: true,
      status: true,
      user: {
        select: {
          name: true,
          email: true,
        },
      },
    },
  },
  proxyWorker: {
    select: {
      id: true,
      displayName: true,
      status: true,
    },
  },
  workReport: {
    select: {
      id: true,
      status: true,
    },
  },
} as const;

function isMemberReportStatus(
  value: string,
): value is MemberAssignmentReportStatus {
  return (
    value === "draft" ||
    value === "submitted" ||
    value === "accepted" ||
    value === "rejected"
  );
}

type AssignmentRecord = Prisma.shift_assignmentsGetPayload<{
  include: typeof assignmentInclude;
}>;
type Tx = Prisma.TransactionClient;

type LockedWeek = {
  id: string;
  status: "draft" | "published" | "closed";
  weekStart: string;
};

type LockedShift = {
  id: string;
  scheduleWeekId: string;
  status: "scheduled" | "cancelled";
  glovoAccountId: string;
  glovoAccountLabel: string;
  glovoAccountStatus: ActiveStatus;
  startsAt: Date;
  endsAt: Date;
};

type ResolvedAssignee = {
  kind: AssigneeKind;
  memberProfileId: string | null;
  proxyWorkerId: string | null;
  assigneeKey: string;
  active: boolean;
};

type MemberContext = {
  userId: string;
  profileId: string;
  status: MemberStatus;
};

function isAssignmentStatus(value: string): value is AssignmentStatusName {
  return (
    value === AssignmentStatus.requested ||
    value === AssignmentStatus.approved ||
    value === AssignmentStatus.rejected ||
    value === AssignmentStatus.cancelled
  );
}

function isWeekStatus(value: string): value is LockedWeek["status"] {
  return (
    value === ScheduleWeekStatus.draft ||
    value === ScheduleWeekStatus.published ||
    value === ScheduleWeekStatus.closed
  );
}

function isShiftStatus(value: string): value is LockedShift["status"] {
  return value === ShiftStatus.scheduled || value === ShiftStatus.cancelled;
}

function isActiveStatus(value: string): value is ActiveStatus {
  return value === "active" || value === "inactive";
}

function cleanNote(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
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

function rangesOverlap(
  leftStart: Date,
  leftEnd: Date,
  rightStart: Date,
  rightEnd: Date,
): boolean {
  return leftStart < rightEnd && leftEnd > rightStart;
}

function overlapMessage(
  audience: "member" | "admin",
  startsAt: Date,
  endsAt: Date,
): string {
  const start = formatMadrid(startsAt);
  const end = formatMadrid(endsAt);
  const endLabel = end.date === start.date ? end.time : `${end.date} ${end.time}`;
  const subject = audience === "member" ? "You already have" : "This person already has";
  return `${subject} a shift from ${start.time} to ${endLabel} on ${start.date}.`;
}

function madridFields(startsAt: Date, endsAt: Date) {
  const start = formatMadrid(startsAt);
  const end = formatMadrid(endsAt);
  return {
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    date: start.date,
    endDate: end.date,
    startTime: start.time,
    endTime: end.time,
  };
}

function auditPayload(
  row: {
    id: string;
    shiftId: string;
    glovoAccountId: string;
    assigneeKey: string;
    status: string;
    startsAt: Date;
    endsAt: Date;
    decisionNote?: string | null;
  },
  scheduleWeekId: string,
  extra?: Record<string, string | boolean>,
): Prisma.InputJsonObject {
  const start = formatMadrid(row.startsAt);
  const end = formatMadrid(row.endsAt);
  return {
    id: row.id,
    shiftId: row.shiftId,
    glovoAccountId: row.glovoAccountId,
    scheduleWeekId,
    assigneeKey: row.assigneeKey,
    status: row.status,
    date: start.date,
    endDate: end.date,
    startTime: start.time,
    endTime: end.time,
    ...(row.decisionNote ? { decisionNote: row.decisionNote } : {}),
    ...extra,
  };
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

  if (!profile || !isActiveStatus(profile.status)) {
    throw new HTTPException(404, { message: "Member profile not found" });
  }

  return {
    userId: session.user.id,
    profileId: profile.id,
    status: profile.status,
  };
}

function errorDetails(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return `${error.code} ${error.message} ${JSON.stringify(error.meta ?? {})}`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "";
}

function rethrowAssignmentError(error: unknown): never {
  if (error instanceof HTTPException) {
    throw error;
  }

  const details = errorDetails(error);

  if (
    details.includes("shift_assignments_no_assignee_overlap") ||
    (details.includes("23P01") && details.toLowerCase().includes("assignee"))
  ) {
    throw new HTTPException(409, {
      message: "This person already has an overlapping shift request or assignment.",
    });
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    if (
      details.includes("shift_assignments_one_open") ||
      details.includes("assigneeKey")
    ) {
      throw new HTTPException(409, {
        message: "This person already has an open request or assignment for this shift.",
      });
    }

    throw new HTTPException(409, {
      message: "This shift already has an approved assignment.",
    });
  }

  throw error;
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
      entityType: "shift_assignments",
      entityId: input.entityId,
      ...(input.before ? { before: input.before } : {}),
      after: input.after,
    },
  });
}

async function lockWeek(tx: Tx, id: string): Promise<LockedWeek> {
  const rows = await tx.$queryRaw<
    Array<{ id: string; status: string; weekStart: string }>
  >`
    SELECT
      id,
      status::text AS status,
      to_char("weekStart", 'YYYY-MM-DD') AS "weekStart"
    FROM schedule_weeks
    WHERE id = ${id}
    FOR UPDATE
  `;
  const row = rows[0];

  if (!row || !isWeekStatus(row.status) || !isValidDateOnly(row.weekStart)) {
    throw new HTTPException(404, { message: "Schedule not found" });
  }

  return {
    id: row.id,
    status: row.status,
    weekStart: row.weekStart,
  };
}

async function lockShift(tx: Tx, id: string): Promise<LockedShift> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      scheduleWeekId: string;
      status: string;
      glovoAccountId: string;
      glovoAccountLabel: string;
      glovoAccountStatus: string;
      startsAt: Date | string;
      endsAt: Date | string;
    }>
  >`
    SELECT
      s.id,
      s."scheduleWeekId",
      s.status::text AS status,
      s."glovoAccountId",
      g.label AS "glovoAccountLabel",
      g.status::text AS "glovoAccountStatus",
      s."startsAt",
      s."endsAt"
    FROM shifts s
    JOIN glovo_accounts g ON g.id = s."glovoAccountId"
    WHERE s.id = ${id}
    FOR UPDATE OF s
  `;
  const row = rows[0];
  const startsAt = row ? asDate(row.startsAt) : null;
  const endsAt = row ? asDate(row.endsAt) : null;

  if (
    !row ||
    !isShiftStatus(row.status) ||
    !isActiveStatus(row.glovoAccountStatus) ||
    !startsAt ||
    !endsAt
  ) {
    throw new HTTPException(404, { message: "Shift not found" });
  }

  return {
    id: row.id,
    scheduleWeekId: row.scheduleWeekId,
    status: row.status,
    glovoAccountId: row.glovoAccountId,
    glovoAccountLabel: row.glovoAccountLabel,
    glovoAccountStatus: row.glovoAccountStatus,
    startsAt,
    endsAt,
  };
}

const CROSS_DATE_ASSIGNMENT_MESSAGE =
  "This shift crosses midnight and cannot be requested or assigned.";

function assertSameMadridDate(startsAt: Date, endsAt: Date) {
  const start = formatMadrid(startsAt);
  const end = formatMadrid(endsAt);

  if (start.date !== end.date) {
    throw new HTTPException(409, { message: CROSS_DATE_ASSIGNMENT_MESSAGE });
  }
}

function assertWritable(week: LockedWeek, shift: LockedShift) {
  if (week.status === ScheduleWeekStatus.closed) {
    throw new HTTPException(409, { message: "Closed schedules are read-only" });
  }

  if (week.status !== ScheduleWeekStatus.published) {
    throw new HTTPException(409, {
      message: "Only a published schedule can accept assignment changes",
    });
  }

  if (shift.status !== ShiftStatus.scheduled) {
    throw new HTTPException(409, { message: "Cancelled shifts cannot be assigned" });
  }

  if (shift.glovoAccountStatus !== "active") {
    throw new HTTPException(409, { message: "This Glovo account is inactive." });
  }
}

async function loadWritableShift(
  tx: Tx,
  shiftId: string,
): Promise<{ week: LockedWeek; shift: LockedShift }> {
  const pointer = await tx.shifts.findUnique({
    where: { id: shiftId },
    select: { scheduleWeekId: true },
  });

  if (!pointer) {
    throw new HTTPException(404, { message: "Shift not found" });
  }

  const week = await lockWeek(tx, pointer.scheduleWeekId);
  const shift = await lockShift(tx, shiftId);

  if (shift.scheduleWeekId !== week.id) {
    throw new HTTPException(404, { message: "Shift not found" });
  }

  assertWritable(week, shift);
  return { week, shift };
}

async function resolveAssignee(
  tx: Tx,
  input: { memberProfileId?: string; proxyWorkerId?: string },
): Promise<ResolvedAssignee> {
  if (input.memberProfileId) {
    const member = await tx.member_profiles.findUnique({
      where: { id: input.memberProfileId },
      select: { id: true, status: true },
    });

    if (!member || !isActiveStatus(member.status)) {
      throw new HTTPException(404, { message: "Member not found" });
    }

    return {
      kind: "member",
      memberProfileId: member.id,
      proxyWorkerId: null,
      assigneeKey: `member:${member.id}`,
      active: member.status === "active",
    };
  }

  if (input.proxyWorkerId) {
    const proxy = await tx.proxy_workers.findUnique({
      where: { id: input.proxyWorkerId },
      select: { id: true, status: true },
    });

    if (!proxy || !isActiveStatus(proxy.status)) {
      throw new HTTPException(404, { message: "Proxy worker not found" });
    }

    return {
      kind: "proxy",
      memberProfileId: null,
      proxyWorkerId: proxy.id,
      assigneeKey: `proxy:${proxy.id}`,
      active: proxy.status === "active",
    };
  }

  throw new HTTPException(400, { message: "Choose a member or a proxy worker" });
}

function assertAssigneeActive(assignee: ResolvedAssignee) {
  if (assignee.active) {
    return;
  }

  throw new HTTPException(409, {
    message:
      assignee.kind === "member"
        ? "This member is inactive and cannot be assigned."
        : "This proxy worker is inactive and cannot be assigned.",
  });
}

async function findOpen(tx: Tx, shiftId: string, assigneeKey: string) {
  return tx.shift_assignments.findFirst({
    where: {
      shiftId,
      assigneeKey,
      status: { in: [AssignmentStatus.requested, AssignmentStatus.approved] },
    },
    include: assignmentInclude,
  });
}

async function findApproved(tx: Tx, shiftId: string) {
  return tx.shift_assignments.findFirst({
    where: { shiftId, status: AssignmentStatus.approved },
    include: assignmentInclude,
  });
}

async function assertNoOverlap(
  tx: Tx,
  input: {
    assigneeKey: string;
    startsAt: Date;
    endsAt: Date;
    excludeAssignmentId?: string;
    audience: "member" | "admin";
  },
) {
  const conflict = await tx.shift_assignments.findFirst({
    where: {
      assigneeKey: input.assigneeKey,
      status: { in: [AssignmentStatus.requested, AssignmentStatus.approved] },
      startsAt: { lt: input.endsAt },
      endsAt: { gt: input.startsAt },
      ...(input.excludeAssignmentId ? { id: { not: input.excludeAssignmentId } } : {}),
    },
    select: { startsAt: true, endsAt: true },
  });

  if (conflict) {
    throw new HTTPException(409, {
      message: overlapMessage(input.audience, conflict.startsAt, conflict.endsAt),
    });
  }
}

async function assertNoWorkReport(tx: Tx, assignmentId: string, action: "cancel" | "reassign") {
  const report = await tx.work_reports.findUnique({
    where: { shiftAssignmentId: assignmentId },
    select: { id: true, status: true },
  });

  if (!report) {
    return;
  }

  if (report.status === "draft") {
    await deleteProxyDraftInTx(tx, assignmentId);
    return;
  }

  throw new HTTPException(409, {
    message:
      action === "cancel"
        ? "This assignment has a work report and cannot be cancelled."
        : "This assignment has a work report and cannot be reassigned.",
  });
}

async function loadAssignment(tx: Tx, id: string): Promise<AssignmentRecord> {
  const row = await tx.shift_assignments.findUnique({
    where: { id },
    include: assignmentInclude,
  });

  if (!row || !isAssignmentStatus(row.status)) {
    throw new HTTPException(404, { message: "Assignment not found" });
  }

  return row;
}

function assigneeFields(assignee: ResolvedAssignee) {
  return {
    memberProfileId: assignee.memberProfileId,
    proxyWorkerId: assignee.proxyWorkerId,
    assigneeKey: assignee.assigneeKey,
  };
}

async function insertApproved(
  tx: Tx,
  input: {
    shift: LockedShift;
    assignee: ResolvedAssignee;
    actorUserId: string;
    decisionNote: string | null;
    hourlyRateCents: number | null;
  },
): Promise<AssignmentRecord> {
  const reviewedAt = new Date();
  return tx.shift_assignments.create({
    data: {
      shiftId: input.shift.id,
      ...assigneeFields(input.assignee),
      hourlyRateCents: input.hourlyRateCents,
      glovoAccountId: input.shift.glovoAccountId,
      startsAt: input.shift.startsAt,
      endsAt: input.shift.endsAt,
      status: AssignmentStatus.approved,
      reviewedAt,
      reviewedByUserId: input.actorUserId,
      decisionNote: input.decisionNote,
    },
    include: assignmentInclude,
  });
}

async function promoteRequested(
  tx: Tx,
  row: AssignmentRecord,
  actorUserId: string,
  decisionNote: string | null,
  hourlyRateCents: number | null,
): Promise<AssignmentRecord> {
  const reviewedAt = new Date();
  const updated = await tx.shift_assignments.updateMany({
    where: { id: row.id, status: AssignmentStatus.requested },
    data: {
      status: AssignmentStatus.approved,
      reviewedAt,
      reviewedByUserId: actorUserId,
      decisionNote,
      hourlyRateCents,
    },
  });

  if (updated.count !== 1) {
    throw new HTTPException(409, { message: "This request is no longer pending." });
  }

  return loadAssignment(tx, row.id);
}

function resolveAssignHourlyRate(input: AssignBody): number | null {
  if (input.proxyWorkerId) {
    if (typeof input.hourlyRateCents !== "number" || input.hourlyRateCents <= 0) {
      throw new HTTPException(400, {
        message: "Hourly rate is required for a proxy worker.",
      });
    }
    return input.hourlyRateCents;
  }

  return null;
}

async function rejectOtherRequests(
  tx: Tx,
  input: { shiftId: string; keepId: string; actorUserId: string; weekId: string },
) {
  const others = await tx.shift_assignments.findMany({
    where: {
      shiftId: input.shiftId,
      status: AssignmentStatus.requested,
      id: { not: input.keepId },
    },
    include: assignmentInclude,
  });
  const reviewedAt = new Date();

  for (const row of others) {
    const updated = await tx.shift_assignments.updateMany({
      where: { id: row.id, status: AssignmentStatus.requested },
      data: {
        status: AssignmentStatus.rejected,
        reviewedAt,
        reviewedByUserId: input.actorUserId,
        decisionNote: AUTO_REJECT_NOTE,
      },
    });

    if (updated.count !== 1) {
      continue;
    }

    await writeAudit(tx, {
      actorUserId: input.actorUserId,
      action: "assignment.reject",
      entityId: row.id,
      before: auditPayload(row, input.weekId),
      after: auditPayload(
        { ...row, status: AssignmentStatus.rejected, decisionNote: AUTO_REJECT_NOTE },
        input.weekId,
        { autoRejected: true },
      ),
    });
  }
}

function mapAdmin(row: AssignmentRecord): AdminAssignment {
  if (
    !isAssignmentStatus(row.status) ||
    (row.memberProfile && !isActiveStatus(row.memberProfile.status)) ||
    (row.proxyWorker && !isActiveStatus(row.proxyWorker.status))
  ) {
    throw new HTTPException(500, { message: "Internal server error" });
  }

  const kind: AssigneeKind = row.memberProfileId ? "member" : "proxy";

  return {
    id: row.id,
    shiftId: row.shiftId,
    scheduleWeekId: row.shift.scheduleWeekId,
    status: row.status,
    assigneeKind: kind,
    assigneeKey: row.assigneeKey,
    memberProfileId: row.memberProfile?.id ?? null,
    memberName: row.memberProfile?.user.name ?? null,
    memberEmail: row.memberProfile?.user.email ?? null,
    memberStatus: row.memberProfile?.status ?? null,
    proxyWorkerId: row.proxyWorker?.id ?? null,
    proxyDisplayName: row.proxyWorker?.displayName ?? null,
    proxyStatus: row.proxyWorker?.status ?? null,
    hourlyRateCents: row.hourlyRateCents,
    glovoAccountLabel: row.shift.glovoAccount.label,
    ...madridFields(row.startsAt, row.endsAt),
    requestedAt: row.requestedAt.toISOString(),
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    decisionNote: row.decisionNote,
  };
}

function mapMember(row: AssignmentRecord): MemberAssignment {
  if (!isAssignmentStatus(row.status) || !isWeekStatus(row.shift.scheduleWeek.status)) {
    throw new HTTPException(500, { message: "Internal server error" });
  }

  const reportStatus =
    row.workReport && isMemberReportStatus(row.workReport.status)
      ? row.workReport.status
      : null;

  return {
    id: row.id,
    shiftId: row.shiftId,
    scheduleWeekId: row.shift.scheduleWeekId,
    weekStart: formatUtcDateOnly(row.shift.scheduleWeek.weekStart),
    weekStatus: row.shift.scheduleWeek.status,
    status: row.status,
    glovoAccountLabel: row.shift.glovoAccount.label,
    ...madridFields(row.startsAt, row.endsAt),
    requestedAt: row.requestedAt.toISOString(),
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    decisionNote: row.decisionNote,
    reportId: row.workReport?.id ?? null,
    reportStatus,
  };
}

function mapSummaryShift(
  shift: {
    id: string;
    startsAt: Date;
    endsAt: Date;
    glovoAccount: { label: string };
  },
  approved: AssignmentRecord | undefined,
  requestedCount: number,
): AssignmentSummaryShift {
  return {
    id: shift.id,
    glovoAccountLabel: shift.glovoAccount.label,
    ...madridFields(shift.startsAt, shift.endsAt),
    approved: approved ? toApprovedAssignee(approved) : null,
    requestedCount,
  };
}

function toApprovedAssignee(row: AssignmentRecord): AssignmentSummaryShift["approved"] {
  const mapped = mapAdmin(row);
  return {
    assignmentId: mapped.id,
    assigneeKind: mapped.assigneeKind,
    memberProfileId: mapped.memberProfileId,
    memberName: mapped.memberName,
    memberEmail: mapped.memberEmail,
    memberStatus: mapped.memberStatus,
    proxyWorkerId: mapped.proxyWorkerId,
    proxyDisplayName: mapped.proxyDisplayName,
    proxyStatus: mapped.proxyStatus,
    hourlyRateCents: mapped.hourlyRateCents,
  };
}

async function approveResolved(
  tx: Tx,
  input: {
    shift: LockedShift;
    week: LockedWeek;
    assignee: ResolvedAssignee;
    actorUserId: string;
    decisionNote: string | null;
    audience: "member" | "admin";
    hourlyRateCents: number | null;
  },
): Promise<{ row: AssignmentRecord; promoted: boolean }> {
  assertSameMadridDate(input.shift.startsAt, input.shift.endsAt);
  assertAssigneeActive(input.assignee);
  const approved = await findApproved(tx, input.shift.id);
  const open = await findOpen(tx, input.shift.id, input.assignee.assigneeKey);

  if (approved && approved.assigneeKey === input.assignee.assigneeKey) {
    throw new HTTPException(409, {
      message: "This person is already assigned to this shift.",
    });
  }

  if (approved) {
    throw new HTTPException(409, {
      message: "This shift already has an approved assignment.",
    });
  }

  await assertNoOverlap(tx, {
    assigneeKey: input.assignee.assigneeKey,
    startsAt: input.shift.startsAt,
    endsAt: input.shift.endsAt,
    excludeAssignmentId: open?.id,
    audience: input.audience,
  });

  const promoted = open?.status === AssignmentStatus.requested;
  const row = promoted
    ? await promoteRequested(
        tx,
        open,
        input.actorUserId,
        input.decisionNote,
        input.hourlyRateCents,
      )
    : await insertApproved(tx, input);

  await rejectOtherRequests(tx, {
    shiftId: input.shift.id,
    keepId: row.id,
    actorUserId: input.actorUserId,
    weekId: input.week.id,
  });

  if (row.proxyWorkerId && !row.memberProfileId) {
    await ensureProxyDraftInTx(tx, row.id);
  }

  return { row, promoted };
}

export const assignmentService = {
  list: async (query: AssignmentListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery({
      page: query.page,
      limit: query.limit,
    });
    const where: Prisma.shift_assignmentsWhereInput = {
      ...(query.shiftId ? { shiftId: query.shiftId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.memberProfileId ? { memberProfileId: query.memberProfileId } : {}),
      ...(query.proxyWorkerId ? { proxyWorkerId: query.proxyWorkerId } : {}),
      ...(query.scheduleWeekId
        ? { shift: { scheduleWeekId: query.scheduleWeekId } }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.shift_assignments.findMany({
        where,
        include: assignmentInclude,
        skip,
        take,
        orderBy: [{ startsAt: "desc" }, { requestedAt: "desc" }],
      }),
      prisma.shift_assignments.count({ where }),
    ]);

    return {
      data: rows.map(mapAdmin),
      meta: { page, limit, total },
    };
  },

  summary: async (scheduleWeekId: string) => {
    await requireAdminId();
    const week = await prisma.schedule_weeks.findUnique({
      where: { id: scheduleWeekId },
      select: { id: true },
    });

    if (!week) {
      throw new HTTPException(404, { message: "Schedule not found" });
    }

    const shifts = await prisma.shifts.findMany({
      where: { scheduleWeekId, status: ShiftStatus.scheduled },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        glovoAccount: { select: { label: true } },
      },
      orderBy: { startsAt: "asc" },
    });
    const rows = await prisma.shift_assignments.findMany({
      where: {
        shiftId: { in: shifts.map((shift) => shift.id) },
        status: { in: [AssignmentStatus.requested, AssignmentStatus.approved] },
      },
      include: assignmentInclude,
    });

    return {
      data: shifts.map((shift) => {
        const related = rows.filter((row) => row.shiftId === shift.id);
        const approved = related.find((row) => row.status === AssignmentStatus.approved);
        const requestedCount = related.filter(
          (row) => row.status === AssignmentStatus.requested,
        ).length;
        return mapSummaryShift(shift, approved, requestedCount);
      }),
    };
  },

  directAssign: async (shiftId: string, input: AssignBody) => {
    const actorUserId = await requireAdminId();

    try {
      const row = await prisma.$transaction(async (tx) => {
        const loaded = await loadWritableShift(tx, shiftId);
        const assignee = await resolveAssignee(tx, input);
        const result = await approveResolved(tx, {
          ...loaded,
          assignee,
          actorUserId,
          decisionNote: cleanNote(input.decisionNote),
          audience: "admin",
          hourlyRateCents: resolveAssignHourlyRate(input),
        });
        await writeAudit(tx, {
          actorUserId,
          action: "assignment.direct_assign",
          entityId: result.row.id,
          ...(result.promoted
            ? {
                before: auditPayload(
                  { ...result.row, status: AssignmentStatus.requested, decisionNote: null },
                  loaded.week.id,
                ),
              }
            : {}),
          after: auditPayload(
            result.row,
            loaded.week.id,
            result.promoted ? { promoted: true } : undefined,
          ),
        });
        return result.row;
      });

      return mapAdmin(row);
    } catch (error) {
      rethrowAssignmentError(error);
    }
  },

  approve: async (id: string, input: DecisionBody) => {
    const actorUserId = await requireAdminId();

    try {
      const row = await prisma.$transaction(async (tx) => {
        const existing = await loadAssignment(tx, id);
        const loaded = await loadWritableShift(tx, existing.shiftId);

        if (existing.status !== AssignmentStatus.requested) {
          throw new HTTPException(409, { message: "This request is no longer pending." });
        }

        assertSameMadridDate(loaded.shift.startsAt, loaded.shift.endsAt);
        const assignee = await resolveAssignee(tx, {
          memberProfileId: existing.memberProfileId ?? undefined,
          proxyWorkerId: existing.proxyWorkerId ?? undefined,
        });
        assertAssigneeActive(assignee);
        const approved = await findApproved(tx, existing.shiftId);

        if (approved) {
          throw new HTTPException(409, {
            message: "This shift already has an approved assignment.",
          });
        }

        await assertNoOverlap(tx, {
          assigneeKey: existing.assigneeKey,
          startsAt: loaded.shift.startsAt,
          endsAt: loaded.shift.endsAt,
          excludeAssignmentId: existing.id,
          audience: "admin",
        });
        const promoted = await promoteRequested(
          tx,
          existing,
          actorUserId,
          cleanNote(input.decisionNote),
          existing.hourlyRateCents,
        );
        await rejectOtherRequests(tx, {
          shiftId: existing.shiftId,
          keepId: promoted.id,
          actorUserId,
          weekId: loaded.week.id,
        });
        await writeAudit(tx, {
          actorUserId,
          action: "assignment.approve",
          entityId: promoted.id,
          before: auditPayload(existing, loaded.week.id),
          after: auditPayload(promoted, loaded.week.id),
        });
        if (promoted.proxyWorkerId && !promoted.memberProfileId) {
          await ensureProxyDraftInTx(tx, promoted.id);
        }
        return promoted;
      });

      return mapAdmin(row);
    } catch (error) {
      rethrowAssignmentError(error);
    }
  },

  reject: async (id: string, input: DecisionBody) => {
    const actorUserId = await requireAdminId();

    try {
      const row = await prisma.$transaction(async (tx) => {
        const existing = await loadAssignment(tx, id);
        const loaded = await loadWritableShift(tx, existing.shiftId);

        if (existing.status !== AssignmentStatus.requested) {
          throw new HTTPException(409, { message: "This request is no longer pending." });
        }

        const reviewedAt = new Date();
        const decisionNote = cleanNote(input.decisionNote);
        const updated = await tx.shift_assignments.updateMany({
          where: { id: existing.id, status: AssignmentStatus.requested },
          data: {
            status: AssignmentStatus.rejected,
            reviewedAt,
            reviewedByUserId: actorUserId,
            decisionNote,
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, { message: "This request is no longer pending." });
        }

        const rejected = await loadAssignment(tx, existing.id);
        await writeAudit(tx, {
          actorUserId,
          action: "assignment.reject",
          entityId: rejected.id,
          before: auditPayload(existing, loaded.week.id),
          after: auditPayload(rejected, loaded.week.id),
        });
        return rejected;
      });

      return mapAdmin(row);
    } catch (error) {
      rethrowAssignmentError(error);
    }
  },

  cancel: async (id: string, input: DecisionBody) => {
    const actorUserId = await requireAdminId();

    try {
      const row = await prisma.$transaction(async (tx) => {
        const existing = await loadAssignment(tx, id);
        const loaded = await loadWritableShift(tx, existing.shiftId);

        if (existing.status === AssignmentStatus.approved) {
          await assertNoWorkReport(tx, existing.id, "cancel");
        } else if (existing.status !== AssignmentStatus.requested) {
          throw new HTTPException(409, {
            message: "Only a pending request or an approved assignment can be cancelled.",
          });
        }

        const reviewedAt = new Date();
        const decisionNote = cleanNote(input.decisionNote);
        const updated = await tx.shift_assignments.updateMany({
          where: { id: existing.id, status: existing.status },
          data: {
            status: AssignmentStatus.cancelled,
            reviewedAt,
            reviewedByUserId: actorUserId,
            decisionNote,
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, {
            message: "This assignment can no longer be cancelled.",
          });
        }

        const cancelled = await loadAssignment(tx, existing.id);
        await writeAudit(tx, {
          actorUserId,
          action: "assignment.cancel",
          entityId: cancelled.id,
          before: auditPayload(existing, loaded.week.id),
          after: auditPayload(cancelled, loaded.week.id),
        });
        return cancelled;
      });

      return mapAdmin(row);
    } catch (error) {
      rethrowAssignmentError(error);
    }
  },

  reassign: async (id: string, input: AssignBody) => {
    const actorUserId = await requireAdminId();

    try {
      const row = await prisma.$transaction(async (tx) => {
        const existing = await loadAssignment(tx, id);
        const loaded = await loadWritableShift(tx, existing.shiftId);

        if (existing.status !== AssignmentStatus.approved) {
          throw new HTTPException(409, {
            message: "This assignment is no longer approved.",
          });
        }

        assertSameMadridDate(loaded.shift.startsAt, loaded.shift.endsAt);
        await assertNoWorkReport(tx, existing.id, "reassign");
        const assignee = await resolveAssignee(tx, input);
        assertAssigneeActive(assignee);
        const hourlyRateCents = resolveAssignHourlyRate(input);

        if (assignee.assigneeKey === existing.assigneeKey) {
          throw new HTTPException(409, {
            message: "This person is already assigned to this shift.",
          });
        }

        const open = await findOpen(tx, existing.shiftId, assignee.assigneeKey);
        await assertNoOverlap(tx, {
          assigneeKey: assignee.assigneeKey,
          startsAt: loaded.shift.startsAt,
          endsAt: loaded.shift.endsAt,
          excludeAssignmentId: open?.id,
          audience: "admin",
        });

        const reviewedAt = new Date();
        const decisionNote = cleanNote(input.decisionNote);
        const cancelled = await tx.shift_assignments.updateMany({
          where: { id: existing.id, status: AssignmentStatus.approved },
          data: {
            status: AssignmentStatus.cancelled,
            reviewedAt,
            reviewedByUserId: actorUserId,
            decisionNote,
          },
        });

        if (cancelled.count !== 1) {
          throw new HTTPException(409, {
            message: "This assignment is no longer approved.",
          });
        }

        const stillApproved = await findApproved(tx, existing.shiftId);

        if (stillApproved) {
          throw new HTTPException(409, {
            message: "This shift already has an approved assignment.",
          });
        }

        const promoted = open?.status === AssignmentStatus.requested;
        const replacement = promoted
          ? await promoteRequested(tx, open, actorUserId, decisionNote, hourlyRateCents)
          : await insertApproved(tx, {
              shift: loaded.shift,
              assignee,
              actorUserId,
              decisionNote,
              hourlyRateCents,
            });
        await rejectOtherRequests(tx, {
          shiftId: existing.shiftId,
          keepId: replacement.id,
          actorUserId,
          weekId: loaded.week.id,
        });
        await writeAudit(tx, {
          actorUserId,
          action: "assignment.reassign",
          entityId: replacement.id,
          before: {
            cancelledAssignmentId: existing.id,
            assigneeKey: existing.assigneeKey,
            status: AssignmentStatus.approved,
            shiftId: existing.shiftId,
            glovoAccountId: existing.glovoAccountId,
          },
          after: auditPayload(
            replacement,
            loaded.week.id,
            promoted ? { promoted: true } : { promoted: false },
          ),
        });
        if (replacement.proxyWorkerId && !replacement.memberProfileId) {
          await ensureProxyDraftInTx(tx, replacement.id);
        }
        return replacement;
      });

      return mapAdmin(row);
    } catch (error) {
      rethrowAssignmentError(error);
    }
  },

  setProxyRate: async (id: string, input: SetProxyRateInput) => {
    const actorUserId = await requireAdminId();

    try {
      const row = await prisma.$transaction(async (tx) => {
        const existing = await loadAssignment(tx, id);

        if (existing.status !== AssignmentStatus.approved) {
          throw new HTTPException(409, {
            message: "Only an approved assignment can receive a proxy rate.",
          });
        }

        if (!existing.proxyWorkerId || existing.memberProfileId) {
          throw new HTTPException(409, {
            message: "Hourly rate can only be set on a proxy assignment.",
          });
        }

        const updated = await tx.shift_assignments.updateMany({
          where: {
            id: existing.id,
            status: AssignmentStatus.approved,
            proxyWorkerId: { not: null },
          },
          data: { hourlyRateCents: input.hourlyRateCents },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, {
            message: "This assignment can no longer receive a proxy rate.",
          });
        }

        const next = await loadAssignment(tx, existing.id);
        await writeAudit(tx, {
          actorUserId,
          action: "assignment.set_proxy_rate",
          entityId: next.id,
          before: {
            id: existing.id,
            shiftId: existing.shiftId,
            glovoAccountId: existing.glovoAccountId,
            hourlyRateCents: existing.hourlyRateCents,
          },
          after: {
            id: next.id,
            shiftId: next.shiftId,
            glovoAccountId: next.glovoAccountId,
            hourlyRateCents: next.hourlyRateCents,
          },
        });

        const report = await tx.work_reports.findUnique({
          where: { shiftAssignmentId: next.id },
          select: {
            id: true,
            status: true,
            proxyPayment: { select: { id: true } },
          },
        });

        if (
          report?.status === "accepted" &&
          !report.proxyPayment &&
          next.hourlyRateCents !== null
        ) {
          await createProxyPaymentInTx(tx, {
            workReportId: report.id,
            actorUserId,
          });
        }

        return next;
      });

      return mapAdmin(row);
    } catch (error) {
      rethrowAssignmentError(error);
    }
  },

  listMemberWeeks: async (query: MemberWeekListQuery) => {
    await requireMember();
    const { skip, take, page, limit } = getPaginationQuery({
      page: query.page,
      limit: query.limit,
    });
    const where: Prisma.schedule_weeksWhereInput = {
      status: query.status ?? {
        in: [ScheduleWeekStatus.published, ScheduleWeekStatus.closed],
      },
      ...(query.search ? { weekStart: dateOnlyToUtcDate(query.search) } : {}),
    };
    const [weeks, total] = await prisma.$transaction([
      prisma.schedule_weeks.findMany({
        where,
        include: {
          _count: {
            select: {
              shifts: { where: { status: ShiftStatus.scheduled } },
            },
          },
        },
        skip,
        take,
        orderBy: { weekStart: "desc" },
      }),
      prisma.schedule_weeks.count({ where }),
    ]);

    const data: MemberWeekSummary[] = weeks.map((week) => {
      if (week.status !== "published" && week.status !== "closed") {
        throw new HTTPException(500, { message: "Internal server error" });
      }

      const weekStart = formatUtcDateOnly(week.weekStart);
      return {
        id: week.id,
        weekStart,
        weekEnd: addCalendarDays(weekStart, 6),
        status: week.status,
        scheduledShiftCount: week._count.shifts,
      };
    });

    return { data, meta: { page, limit, total } };
  },

  getMemberWeek: async (id: string): Promise<MemberWeekDetail> => {
    const member = await requireMember();
    const week = await prisma.schedule_weeks.findUnique({
      where: { id },
      include: {
        shifts: {
          where: { status: ShiftStatus.scheduled },
          include: { glovoAccount: { select: { label: true } } },
          orderBy: { startsAt: "asc" },
        },
      },
    });

    if (
      !week ||
      week.status === ScheduleWeekStatus.draft ||
      (week.status !== ScheduleWeekStatus.published &&
        week.status !== ScheduleWeekStatus.closed)
    ) {
      throw new HTTPException(404, { message: "Schedule not found" });
    }

    const mine = await prisma.shift_assignments.findMany({
      where: {
        memberProfileId: member.profileId,
        status: { in: [AssignmentStatus.requested, AssignmentStatus.approved] },
      },
      select: { id: true, shiftId: true, status: true, startsAt: true, endsAt: true },
    });
    const approvedRows = await prisma.shift_assignments.findMany({
      where: {
        shiftId: { in: week.shifts.map((shift) => shift.id) },
        status: AssignmentStatus.approved,
      },
      select: { shiftId: true, memberProfileId: true },
    });
    const weekStart = formatUtcDateOnly(week.weekStart);
    const shifts: MemberShift[] = week.shifts.map((shift) => {
      const own = mine.find((row) => row.shiftId === shift.id);
      const taken = approvedRows.some(
        (row) => row.shiftId === shift.id && row.memberProfileId !== member.profileId,
      );
      const blocked = mine.some(
        (row) =>
          row.shiftId !== shift.id &&
          rangesOverlap(row.startsAt, row.endsAt, shift.startsAt, shift.endsAt),
      );
      let availability: ShiftAvailability = "available";

      if (own?.status === AssignmentStatus.requested) {
        availability = "requested";
      } else if (own?.status === AssignmentStatus.approved) {
        availability = "approved";
      } else if (taken || approvedRows.some((row) => row.shiftId === shift.id)) {
        availability = "filled";
      } else if (blocked) {
        availability = "blocked";
      } else if (member.status !== "active") {
        availability = "unavailable";
      }

      return {
        id: shift.id,
        glovoAccountLabel: shift.glovoAccount.label,
        ...madridFields(shift.startsAt, shift.endsAt),
        availability,
        myAssignmentId: own?.id ?? null,
      };
    });

    return {
      id: week.id,
      weekStart,
      weekEnd: addCalendarDays(weekStart, 6),
      status: week.status === "closed" ? "closed" : "published",
      scheduledShiftCount: week.shifts.length,
      profileStatus: member.status,
      shifts,
    };
  },

  listOwnAssignments: async (query: MemberAssignmentListQuery) => {
    const member = await requireMember();
    const { skip, take, page, limit } = getPaginationQuery({
      page: query.page,
      limit: query.limit,
    });
    const where: Prisma.shift_assignmentsWhereInput = {
      memberProfileId: member.profileId,
      ...(query.status ? { status: query.status } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.shift_assignments.findMany({
        where,
        include: assignmentInclude,
        skip,
        take,
        orderBy: [{ startsAt: "desc" }, { requestedAt: "desc" }],
      }),
      prisma.shift_assignments.count({ where }),
    ]);

    return { data: rows.map(mapMember), meta: { page, limit, total } };
  },

  requestShift: async (shiftId: string) => {
    const member = await requireMember();

    try {
      const row = await prisma.$transaction(async (tx) => {
        const loaded = await loadWritableShift(tx, shiftId);
        assertSameMadridDate(loaded.shift.startsAt, loaded.shift.endsAt);
        const fresh = await tx.member_profiles.findUnique({
          where: { id: member.profileId },
          select: { status: true },
        });

        if (!fresh || fresh.status !== "active") {
          throw new HTTPException(403, {
            message: "Inactive members cannot request shifts.",
          });
        }

        const assigneeKey = `member:${member.profileId}`;
        const open = await findOpen(tx, loaded.shift.id, assigneeKey);

        if (open) {
          throw new HTTPException(409, {
            message:
              "This person already has an open request or assignment for this shift.",
          });
        }

        const approved = await findApproved(tx, loaded.shift.id);

        if (approved) {
          throw new HTTPException(409, {
            message: "This shift already has an approved assignment.",
          });
        }

        await assertNoOverlap(tx, {
          assigneeKey,
          startsAt: loaded.shift.startsAt,
          endsAt: loaded.shift.endsAt,
          audience: "member",
        });
        const created = await tx.shift_assignments.create({
          data: {
            shiftId: loaded.shift.id,
            memberProfileId: member.profileId,
            assigneeKey,
            glovoAccountId: loaded.shift.glovoAccountId,
            startsAt: loaded.shift.startsAt,
            endsAt: loaded.shift.endsAt,
            status: AssignmentStatus.requested,
          },
          include: assignmentInclude,
        });
        await writeAudit(tx, {
          actorUserId: member.userId,
          action: "assignment.request",
          entityId: created.id,
          after: auditPayload(created, loaded.week.id),
        });
        return created;
      });

      return mapMember(row);
    } catch (error) {
      rethrowAssignmentError(error);
    }
  },

  cancelOwnRequest: async (id: string) => {
    const member = await requireMember();
    const visible = await prisma.shift_assignments.findUnique({
      where: { id },
      select: { memberProfileId: true },
    });

    if (!visible || visible.memberProfileId !== member.profileId) {
      throw new HTTPException(404, { message: "Assignment not found" });
    }

    try {
      const row = await prisma.$transaction(async (tx) => {
        const existing = await loadAssignment(tx, id);

        if (existing.memberProfileId !== member.profileId) {
          throw new HTTPException(404, { message: "Assignment not found" });
        }

        const loaded = await loadWritableShift(tx, existing.shiftId);

        if (existing.status !== AssignmentStatus.requested) {
          throw new HTTPException(409, {
            message: "Only a pending request can be cancelled",
          });
        }

        const reviewedAt = new Date();
        const updated = await tx.shift_assignments.updateMany({
          where: { id: existing.id, status: AssignmentStatus.requested },
          data: {
            status: AssignmentStatus.cancelled,
            reviewedAt,
            reviewedByUserId: member.userId,
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, {
            message: "Only a pending request can be cancelled",
          });
        }

        const cancelled = await loadAssignment(tx, existing.id);
        await writeAudit(tx, {
          actorUserId: member.userId,
          action: "assignment.cancel",
          entityId: cancelled.id,
          before: auditPayload(existing, loaded.week.id),
          after: auditPayload(cancelled, loaded.week.id),
        });
        return cancelled;
      });

      return mapMember(row);
    } catch (error) {
      rethrowAssignmentError(error);
    }
  },

  revealGlovoPass: async (assignmentId: string): Promise<GlovoPassReveal> => {
    const member = await requireMember();

    const assignment = await prisma.shift_assignments.findUnique({
      where: { id: assignmentId },
      select: {
        id: true,
        status: true,
        memberProfileId: true,
        shiftId: true,
        glovoAccountId: true,
        shift: {
          select: {
            glovoAccount: {
              select: {
                id: true,
                status: true,
                loginUsername: true,
                credentialCiphertext: true,
              },
            },
          },
        },
      },
    });

    if (!assignment || assignment.memberProfileId !== member.profileId) {
      throw new HTTPException(404, { message: "Assignment not found" });
    }

    if (assignment.status !== AssignmentStatus.approved) {
      throw new HTTPException(403, {
        message: "Glovo credentials are available only for approved assignments.",
      });
    }

    const account = assignment.shift.glovoAccount;

    if (account.status !== "active") {
      throw new HTTPException(409, {
        message: "This Glovo account is inactive.",
      });
    }

    if (!account.loginUsername || !account.credentialCiphertext) {
      throw new HTTPException(404, {
        message: "Glovo credentials are not configured for this account.",
      });
    }

    let password: string;

    try {
      password = decryptGlovoPassword(account.credentialCiphertext);
    } catch (error) {
      if (error instanceof GlovoCredentialKeyError) {
        throw new HTTPException(503, {
          message: "Glovo credential key is not configured",
        });
      }

      if (error instanceof GlovoCredentialDecryptError) {
        throw new HTTPException(500, {
          message: "Glovo credential could not be decrypted",
        });
      }

      throw error;
    }

    await prisma.audit_logs.create({
      data: {
        actorUserId: member.userId,
        action: "glovo_account.credentials_revealed",
        entityType: "glovo_accounts",
        entityId: account.id,
        after: {
          glovoAccountId: account.id,
          shiftId: assignment.shiftId,
          assignmentId: assignment.id,
          loginUsername: account.loginUsername,
        },
      },
    });

    return {
      loginUsername: account.loginUsername,
      password,
    };
  },
};
