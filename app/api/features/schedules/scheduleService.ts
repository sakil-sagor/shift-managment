import { getPaginationQuery } from "@/app/api/lib/pagination";
import { getSession } from "@/lib/auth";
import {
  addCalendarDays,
  assertInstantInsideWeek,
  dateOnlyToUtcDate,
  formatMadrid,
  isValidDateOnly,
  MadridTimeError,
  resolveShiftRange,
} from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import {
  AssignmentStatus,
  ScheduleWeekStatus,
  ShiftStatus,
  type GlovoAccountStatus,
} from "@/prisma/generated/enums";
import type {
  CreateScheduleInput,
  CreateShiftInput,
  ScheduleDetail,
  ScheduleListQuery,
  ScheduleShift,
  ScheduleStatus,
  ScheduleSummary,
  ShiftRecordStatus,
  UpdateShiftInput,
} from "@/schema/scheduleSchema";
import { HTTPException } from "hono/http-exception";

const shiftInclude = {
  glovoAccount: {
    select: {
      id: true,
      label: true,
      status: true,
    },
  },
} as const;

type ShiftRecord = Prisma.shiftsGetPayload<{ include: typeof shiftInclude }>;
type WeekTransaction = Prisma.TransactionClient;

type LockedWeek = {
  id: string;
  status: ScheduleStatus;
  weekStart: string;
  publishedAt: Date | null;
  closedAt: Date | null;
};

function isScheduleStatus(value: string): value is ScheduleStatus {
  return (
    value === ScheduleWeekStatus.draft ||
    value === ScheduleWeekStatus.published ||
    value === ScheduleWeekStatus.closed
  );
}

function isShiftStatus(value: string): value is ShiftRecordStatus {
  return value === ShiftStatus.scheduled || value === ShiftStatus.cancelled;
}

function isAccountStatus(value: string): value is GlovoAccountStatus {
  return value === "active" || value === "inactive";
}

async function requireActorId(): Promise<string> {
  const session = await getSession();

  if (!session?.user?.id) {
    throw new HTTPException(401, { message: "Unauthorized" });
  }

  if (session.user.role !== "admin") {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  return session.user.id;
}

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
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

function overlapMessage(startsAt: Date, endsAt: Date): string {
  const start = formatMadrid(startsAt);
  const end = formatMadrid(endsAt);
  const endLabel = end.date === start.date ? end.time : `${end.date} ${end.time}`;

  return `This Glovo account already has a shift from ${start.time} to ${endLabel} on ${start.date}.`;
}

function mapShift(shift: ShiftRecord): ScheduleShift {
  const start = formatMadrid(shift.startsAt);
  const end = formatMadrid(shift.endsAt);

  if (!isShiftStatus(shift.status) || !isAccountStatus(shift.glovoAccount.status)) {
    throw new HTTPException(500, { message: "Internal server error" });
  }

  return {
    id: shift.id,
    scheduleWeekId: shift.scheduleWeekId,
    glovoAccountId: shift.glovoAccountId,
    glovoAccountLabel: shift.glovoAccount.label,
    glovoAccountStatus: shift.glovoAccount.status,
    startsAt: shift.startsAt.toISOString(),
    endsAt: shift.endsAt.toISOString(),
    date: start.date,
    endDate: end.date,
    startTime: start.time,
    endTime: end.time,
    status: shift.status,
    createdAt: shift.createdAt.toISOString(),
    updatedAt: shift.updatedAt.toISOString(),
  };
}

function mapSummary(
  week: {
    id: string;
    weekStart: Date;
    status: string;
    publishedAt: Date | null;
    closedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    _count: { shifts: number };
  },
  accountCount: number,
): ScheduleSummary {
  if (!isScheduleStatus(week.status)) {
    throw new HTTPException(500, { message: "Internal server error" });
  }

  const weekStart = `${week.weekStart.getUTCFullYear()}-${String(week.weekStart.getUTCMonth() + 1).padStart(2, "0")}-${String(week.weekStart.getUTCDate()).padStart(2, "0")}`;

  return {
    id: week.id,
    weekStart,
    weekEnd: addCalendarDays(weekStart, 6),
    status: week.status,
    shiftCount: week._count.shifts,
    accountCount,
    publishedAt: toIso(week.publishedAt),
    closedAt: toIso(week.closedAt),
    createdAt: week.createdAt.toISOString(),
    updatedAt: week.updatedAt.toISOString(),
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

function rethrowWriteError(error: unknown): never {
  if (error instanceof HTTPException) {
    throw error;
  }

  const details = errorDetails(error);

  if (
    details.includes("shifts_no_account_overlap") ||
    details.includes("23P01")
  ) {
    throw new HTTPException(409, {
      message: "This Glovo account already has an overlapping shift.",
    });
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    throw new HTTPException(409, {
      message: "A schedule for this week already exists",
    });
  }

  if (details.includes("schedule_weeks_monday_chk")) {
    throw new HTTPException(400, { message: "Week start must be a Monday." });
  }

  if (details.includes("shifts_time_order_chk")) {
    throw new HTTPException(400, {
      message: "End time must be after start time.",
    });
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2003"
  ) {
    if (details.toLowerCase().includes("assignment")) {
      throw new HTTPException(409, {
        message: "This shift cannot be deleted because it is already assigned",
      });
    }

    throw new HTTPException(404, { message: "Glovo account not found" });
  }

  throw error;
}

function throwTimeError(error: unknown): never {
  if (error instanceof MadridTimeError) {
    throw new HTTPException(400, { message: error.message });
  }

  rethrowWriteError(error);
}

async function writeAudit(
  tx: WeekTransaction,
  input: {
    actorUserId: string;
    action: string;
    entityType: "schedule_weeks" | "shifts";
    entityId: string;
    before?: Prisma.InputJsonObject;
    after: Prisma.InputJsonObject;
  },
) {
  await tx.audit_logs.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      ...(input.before ? { before: input.before } : {}),
      after: input.after,
    },
  });
}

function weekAudit(week: {
  id: string;
  weekStart: string;
  status: ScheduleStatus;
  publishedAt: Date | null;
  closedAt: Date | null;
}): Prisma.InputJsonObject {
  return {
    id: week.id,
    weekStart: week.weekStart,
    status: week.status,
    publishedAt: toIso(week.publishedAt),
    closedAt: toIso(week.closedAt),
  };
}

function shiftAudit(shift: {
  id: string;
  scheduleWeekId: string;
  glovoAccountId: string;
  startsAt: Date;
  endsAt: Date;
  status: string;
}): Prisma.InputJsonObject {
  return {
    id: shift.id,
    scheduleWeekId: shift.scheduleWeekId,
    glovoAccountId: shift.glovoAccountId,
    startsAt: shift.startsAt.toISOString(),
    endsAt: shift.endsAt.toISOString(),
    status: shift.status,
  };
}

async function lockWeek(tx: WeekTransaction, id: string): Promise<LockedWeek> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      status: string;
      weekStart: string;
      publishedAt: Date | string | null;
      closedAt: Date | string | null;
    }>
  >`
    SELECT
      id,
      status::text AS status,
      to_char("weekStart", 'YYYY-MM-DD') AS "weekStart",
      "publishedAt",
      "closedAt"
    FROM schedule_weeks
    WHERE id = ${id}
    FOR UPDATE
  `;
  const row = rows[0];

  if (!row || !isScheduleStatus(row.status) || !isValidDateOnly(row.weekStart)) {
    throw new HTTPException(404, { message: "Schedule not found" });
  }

  return {
    id: row.id,
    status: row.status,
    weekStart: row.weekStart,
    publishedAt: asDate(row.publishedAt),
    closedAt: asDate(row.closedAt),
  };
}

function assertEditable(week: LockedWeek) {
  if (week.status === ScheduleWeekStatus.closed) {
    throw new HTTPException(409, { message: "Closed schedules are read-only" });
  }
}

async function findAccount(
  tx: WeekTransaction,
  glovoAccountId: string,
): Promise<{ id: string; label: string; status: GlovoAccountStatus }> {
  const account = await tx.glovo_accounts.findUnique({
    where: { id: glovoAccountId },
    select: { id: true, label: true, status: true },
  });

  if (!account || !isAccountStatus(account.status)) {
    throw new HTTPException(404, { message: "Glovo account not found" });
  }

  return account;
}

function assertAccountActive(account: { label: string; status: GlovoAccountStatus }) {
  if (account.status !== "active") {
    throw new HTTPException(400, {
      message: `Glovo account "${account.label}" is inactive.`,
    });
  }
}

async function assertNoOverlap(
  tx: WeekTransaction,
  input: {
    glovoAccountId: string;
    startsAt: Date;
    endsAt: Date;
    excludeShiftId?: string;
  },
) {
  const conflict = await tx.shifts.findFirst({
    where: {
      glovoAccountId: input.glovoAccountId,
      status: { not: ShiftStatus.cancelled },
      ...(input.excludeShiftId ? { id: { not: input.excludeShiftId } } : {}),
      startsAt: { lt: input.endsAt },
      endsAt: { gt: input.startsAt },
    },
    select: { startsAt: true, endsAt: true },
  });

  if (conflict) {
    throw new HTTPException(409, {
      message: overlapMessage(conflict.startsAt, conflict.endsAt),
    });
  }
}

async function accountCounts(ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();

  if (ids.length === 0) {
    return counts;
  }

  const grouped = await prisma.shifts.groupBy({
    by: ["scheduleWeekId", "glovoAccountId"],
    where: { scheduleWeekId: { in: ids } },
  });

  for (const row of grouped) {
    counts.set(row.scheduleWeekId, (counts.get(row.scheduleWeekId) ?? 0) + 1);
  }

  return counts;
}

async function loadDetail(id: string): Promise<ScheduleDetail> {
  const week = await prisma.schedule_weeks.findUnique({
    where: { id },
    include: {
      _count: { select: { shifts: true } },
      shifts: {
        include: shiftInclude,
        orderBy: { startsAt: "asc" },
      },
    },
  });

  if (!week) {
    throw new HTTPException(404, { message: "Schedule not found" });
  }

  const counts = await accountCounts([week.id]);

  return {
    ...mapSummary(week, counts.get(week.id) ?? 0),
    shifts: week.shifts.map(mapShift),
  };
}

function listWhere(query: ScheduleListQuery): Prisma.schedule_weeksWhereInput {
  const where: Prisma.schedule_weeksWhereInput = {};

  if (
    query.status === ScheduleWeekStatus.draft ||
    query.status === ScheduleWeekStatus.published ||
    query.status === ScheduleWeekStatus.closed
  ) {
    where.status = query.status;
  }

  if (query.search && isValidDateOnly(query.search)) {
    where.weekStart = dateOnlyToUtcDate(query.search);
  }

  return where;
}

export const scheduleService = {
  getSchedules: async (query: ScheduleListQuery) => {
    const { skip, take, page, limit } = getPaginationQuery({
      page: query.page,
      limit: query.limit,
      search: query.search,
    });
    const where = listWhere(query);
    const [weeks, total] = await prisma.$transaction([
      prisma.schedule_weeks.findMany({
        where,
        include: { _count: { select: { shifts: true } } },
        skip,
        take,
        orderBy: { weekStart: "desc" },
      }),
      prisma.schedule_weeks.count({ where }),
    ]);
    const counts = await accountCounts(weeks.map((week) => week.id));

    return {
      data: weeks.map((week) => mapSummary(week, counts.get(week.id) ?? 0)),
      meta: { page, limit, total },
    };
  },

  getSchedule: async (id: string) => {
    return loadDetail(id);
  },

  createSchedule: async (input: CreateScheduleInput) => {
    const actorUserId = await requireActorId();

    try {
      const created = await prisma.$transaction(async (tx) => {
        const week = await tx.schedule_weeks.create({
          data: {
            weekStart: dateOnlyToUtcDate(input.weekStart),
            status: ScheduleWeekStatus.draft,
            createdByUserId: actorUserId,
          },
        });

        await writeAudit(tx, {
          actorUserId,
          action: "schedule_week.create",
          entityType: "schedule_weeks",
          entityId: week.id,
          after: weekAudit({
            id: week.id,
            weekStart: input.weekStart,
            status: ScheduleWeekStatus.draft,
            publishedAt: null,
            closedAt: null,
          }),
        });

        return week;
      });

      return loadDetail(created.id);
    } catch (error) {
      throwTimeError(error);
    }
  },

  publishSchedule: async (id: string) => {
    const actorUserId = await requireActorId();

    try {
      await prisma.$transaction(async (tx) => {
        const week = await lockWeek(tx, id);

        if (week.status === ScheduleWeekStatus.published) {
          throw new HTTPException(409, {
            message: "This schedule is already published",
          });
        }

        if (week.status !== ScheduleWeekStatus.draft) {
          throw new HTTPException(409, {
            message: "Only a draft schedule can be published",
          });
        }

        const shifts = await tx.shifts.findMany({
          where: { scheduleWeekId: week.id },
          include: shiftInclude,
          orderBy: { startsAt: "asc" },
        });
        const scheduled = shifts.filter(
          (shift) => shift.status === ShiftStatus.scheduled,
        );

        if (scheduled.length === 0) {
          throw new HTTPException(400, {
            message: "Add at least one scheduled shift before publishing.",
          });
        }

        for (const shift of shifts) {
          assertInstantInsideWeek(week.weekStart, shift.startsAt, shift.endsAt);

          if (!isAccountStatus(shift.glovoAccount.status)) {
            throw new HTTPException(404, { message: "Glovo account not found" });
          }

          assertAccountActive(shift.glovoAccount);
        }

        for (const shift of scheduled) {
          await assertNoOverlap(tx, {
            glovoAccountId: shift.glovoAccountId,
            startsAt: shift.startsAt,
            endsAt: shift.endsAt,
            excludeShiftId: shift.id,
          });
        }

        const publishedAt = new Date();
        const updated = await tx.schedule_weeks.updateMany({
          where: { id: week.id, status: ScheduleWeekStatus.draft },
          data: {
            status: ScheduleWeekStatus.published,
            publishedAt,
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, {
            message: "Only a draft schedule can be published",
          });
        }

        await writeAudit(tx, {
          actorUserId,
          action: "schedule_week.publish",
          entityType: "schedule_weeks",
          entityId: week.id,
          before: weekAudit(week),
          after: weekAudit({
            ...week,
            status: ScheduleWeekStatus.published,
            publishedAt,
          }),
        });
      });

      return loadDetail(id);
    } catch (error) {
      throwTimeError(error);
    }
  },

  closeSchedule: async (id: string) => {
    const actorUserId = await requireActorId();

    try {
      await prisma.$transaction(async (tx) => {
        const week = await lockWeek(tx, id);

        if (week.status === ScheduleWeekStatus.closed) {
          throw new HTTPException(409, {
            message: "This schedule is already closed",
          });
        }

        if (week.status !== ScheduleWeekStatus.published) {
          throw new HTTPException(409, {
            message: "Only a published schedule can be closed",
          });
        }

        const pendingRequests = await tx.shift_assignments.count({
          where: {
            status: AssignmentStatus.requested,
            shift: { scheduleWeekId: week.id },
          },
        });

        if (pendingRequests > 0) {
          throw new HTTPException(409, {
            message: "Reject or cancel open shift requests before closing this week",
          });
        }

        const closedAt = new Date();
        const updated = await tx.schedule_weeks.updateMany({
          where: { id: week.id, status: ScheduleWeekStatus.published },
          data: {
            status: ScheduleWeekStatus.closed,
            closedAt,
          },
        });

        if (updated.count !== 1) {
          throw new HTTPException(409, {
            message: "Only a published schedule can be closed",
          });
        }

        await writeAudit(tx, {
          actorUserId,
          action: "schedule_week.close",
          entityType: "schedule_weeks",
          entityId: week.id,
          before: weekAudit(week),
          after: weekAudit({
            ...week,
            status: ScheduleWeekStatus.closed,
            closedAt,
          }),
        });
      });

      return loadDetail(id);
    } catch (error) {
      throwTimeError(error);
    }
  },

  deleteSchedule: async (id: string) => {
    const actorUserId = await requireActorId();

    try {
      return await prisma.$transaction(async (tx) => {
        const week = await lockWeek(tx, id);

        if (week.status !== ScheduleWeekStatus.draft) {
          throw new HTTPException(409, {
            message: "Only a draft schedule can be deleted",
          });
        }

        await tx.shifts.deleteMany({ where: { scheduleWeekId: week.id } });
        await tx.schedule_weeks.delete({ where: { id: week.id } });
        await writeAudit(tx, {
          actorUserId,
          action: "schedule_week.delete",
          entityType: "schedule_weeks",
          entityId: week.id,
          before: weekAudit(week),
          after: { deleted: true },
        });

        return {
          id: week.id,
          weekStart: week.weekStart,
          deleted: true as const,
        };
      });
    } catch (error) {
      throwTimeError(error);
    }
  },

  createShift: async (scheduleId: string, input: CreateShiftInput) => {
    const actorUserId = await requireActorId();

    try {
      return await prisma.$transaction(async (tx) => {
        const week = await lockWeek(tx, scheduleId);
        assertEditable(week);
        const range = resolveShiftRange({
          weekStart: week.weekStart,
          date: input.date,
          startTime: input.startTime,
          endTime: input.endTime,
        });
        const account = await findAccount(tx, input.glovoAccountId);
        assertAccountActive(account);
        await assertNoOverlap(tx, {
          glovoAccountId: account.id,
          startsAt: range.startsAt,
          endsAt: range.endsAt,
        });

        const shift = await tx.shifts.create({
          data: {
            scheduleWeekId: week.id,
            glovoAccountId: account.id,
            startsAt: range.startsAt,
            endsAt: range.endsAt,
            status: ShiftStatus.scheduled,
          },
          include: shiftInclude,
        });

        await writeAudit(tx, {
          actorUserId,
          action: "shift.create",
          entityType: "shifts",
          entityId: shift.id,
          after: shiftAudit(shift),
        });

        return mapShift(shift);
      });
    } catch (error) {
      throwTimeError(error);
    }
  },

  updateShift: async (
    scheduleId: string,
    shiftId: string,
    input: UpdateShiftInput,
  ) => {
    const actorUserId = await requireActorId();

    try {
      return await prisma.$transaction(async (tx) => {
        const week = await lockWeek(tx, scheduleId);
        assertEditable(week);
        const existing = await tx.shifts.findFirst({
          where: { id: shiftId, scheduleWeekId: week.id },
          include: shiftInclude,
        });

        if (!existing) {
          throw new HTTPException(404, { message: "Shift not found" });
        }

        const range = resolveShiftRange({
          weekStart: week.weekStart,
          date: input.date,
          startTime: input.startTime,
          endTime: input.endTime,
        });
        const account = await findAccount(tx, input.glovoAccountId);
        assertAccountActive(account);

        if (input.status === ShiftStatus.scheduled) {
          await assertNoOverlap(tx, {
            glovoAccountId: account.id,
            startsAt: range.startsAt,
            endsAt: range.endsAt,
            excludeShiftId: existing.id,
          });
        }

        const shift = await tx.shifts.update({
          where: { id: existing.id },
          data: {
            glovoAccountId: account.id,
            startsAt: range.startsAt,
            endsAt: range.endsAt,
            status: input.status,
          },
          include: shiftInclude,
        });

        await writeAudit(tx, {
          actorUserId,
          action: "shift.update",
          entityType: "shifts",
          entityId: shift.id,
          before: shiftAudit(existing),
          after: shiftAudit(shift),
        });

        return mapShift(shift);
      });
    } catch (error) {
      throwTimeError(error);
    }
  },

  deleteShift: async (scheduleId: string, shiftId: string) => {
    const actorUserId = await requireActorId();

    try {
      return await prisma.$transaction(async (tx) => {
        const week = await lockWeek(tx, scheduleId);
        assertEditable(week);
        const existing = await tx.shifts.findFirst({
          where: { id: shiftId, scheduleWeekId: week.id },
          include: shiftInclude,
        });

        if (!existing) {
          throw new HTTPException(404, { message: "Shift not found" });
        }

        await tx.shifts.delete({ where: { id: existing.id } });
        await writeAudit(tx, {
          actorUserId,
          action: "shift.delete",
          entityType: "shifts",
          entityId: existing.id,
          before: shiftAudit(existing),
          after: { deleted: true },
        });

        return mapShift(existing);
      });
    } catch (error) {
      throwTimeError(error);
    }
  },
};
