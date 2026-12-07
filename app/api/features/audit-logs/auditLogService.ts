import { requireAdminId } from "@/app/api/features/finance/access";
import { getPaginationQuery } from "@/app/api/lib/pagination";
import { addCalendarDays, MadridTimeError, madridLocalToUtc } from "@/lib/madrid-time";
import prisma from "@/lib/prisma";
import { Prisma } from "@/prisma/generated/client";
import type { AuditLogListQuery } from "@/schema/auditLogSchema";
import { HTTPException } from "hono/http-exception";

const secretKeys = new Set([
  "password",
  "credentialciphertext",
  "credential_ciphertext",
  "token",
  "sessiontoken",
  "apikey",
  "secret",
]);

export type AuditLogSummary = {
  id: string;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string;
  glovoAccountId: string | null;
  glovoAccountLabel: string | null;
  shiftId: string | null;
  shiftAssignmentId: string | null;
  workReportId: string | null;
  scheduleWeekId: string | null;
  financialPeriodId: string | null;
  createdAt: string;
};

export type AuditLogDetail = AuditLogSummary & {
  before: unknown;
  after: unknown;
};

type RawAudit = {
  id: string;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string;
  glovoAccountId: string | null;
  glovoAccountLabel: string | null;
  shiftId: string | null;
  shiftAssignmentId: string | null;
  workReportId: string | null;
  scheduleWeekId: string | null;
  financialPeriodId: string | null;
  createdAt: Date | string;
  before: Prisma.JsonValue | null;
  after: Prisma.JsonValue | null;
};

const resolvedCte = Prisma.sql`
WITH resolved AS (
  SELECT
    a.id,
    a."actorUserId",
    u.name AS "actorName",
    u.email AS "actorEmail",
    a.action,
    a."entityType",
    a."entityId",
    a.before,
    a.after,
    a."createdAt",
    COALESCE(
      CASE WHEN a."entityType" = 'glovo_accounts' THEN a."entityId" END,
      shift_direct."glovoAccountId",
      assignment_direct."glovoAccountId",
      report_assignment."glovoAccountId",
      rule."glovoAccountId",
      period."glovoAccountId",
      expense."glovoAccountId",
      payment_assignment."glovoAccountId",
      NULLIF(a.after->>'glovoAccountId', ''),
      NULLIF(a.before->>'glovoAccountId', '')
    ) AS "glovoAccountId",
    COALESCE(
      CASE WHEN a."entityType" = 'shifts' THEN a."entityId" END,
      assignment_direct."shiftId",
      report_assignment."shiftId",
      payment_assignment."shiftId",
      NULLIF(a.after->>'shiftId', ''),
      NULLIF(a.before->>'shiftId', '')
    ) AS "shiftId",
    COALESCE(
      CASE WHEN a."entityType" = 'shift_assignments' THEN a."entityId" END,
      report."shiftAssignmentId",
      payment."shiftAssignmentId",
      NULLIF(a.after->>'shiftAssignmentId', ''),
      NULLIF(a.before->>'shiftAssignmentId', '')
    ) AS "shiftAssignmentId",
    COALESCE(
      CASE WHEN a."entityType" = 'work_reports' THEN a."entityId" END,
      payment."workReportId",
      NULLIF(a.after->>'workReportId', ''),
      NULLIF(a.before->>'workReportId', '')
    ) AS "workReportId",
    COALESCE(
      CASE WHEN a."entityType" = 'schedule_weeks' THEN a."entityId" END,
      shift_direct."scheduleWeekId",
      assignment_shift."scheduleWeekId",
      report_shift."scheduleWeekId",
      NULLIF(a.after->>'scheduleWeekId', ''),
      NULLIF(a.before->>'scheduleWeekId', '')
    ) AS "scheduleWeekId",
    COALESCE(
      CASE WHEN a."entityType" = 'financial_periods' THEN a."entityId" END,
      NULLIF(a.after->>'financialPeriodId', ''),
      NULLIF(a.before->>'financialPeriodId', '')
    ) AS "financialPeriodId"
  FROM audit_logs a
  LEFT JOIN users u ON u.id = a."actorUserId"
  LEFT JOIN shifts shift_direct
    ON a."entityType" = 'shifts' AND shift_direct.id = a."entityId"
  LEFT JOIN shift_assignments assignment_direct
    ON a."entityType" = 'shift_assignments' AND assignment_direct.id = a."entityId"
  LEFT JOIN shifts assignment_shift ON assignment_shift.id = assignment_direct."shiftId"
  LEFT JOIN work_reports report
    ON a."entityType" = 'work_reports' AND report.id = a."entityId"
  LEFT JOIN shift_assignments report_assignment ON report_assignment.id = report."shiftAssignmentId"
  LEFT JOIN shifts report_shift ON report_shift.id = report_assignment."shiftId"
  LEFT JOIN financial_rules rule
    ON a."entityType" = 'financial_rules' AND rule.id = a."entityId"
  LEFT JOIN financial_periods period
    ON a."entityType" = 'financial_periods' AND period.id = a."entityId"
  LEFT JOIN expenses expense
    ON a."entityType" = 'expenses' AND expense.id = a."entityId"
  LEFT JOIN proxy_payments payment
    ON a."entityType" = 'proxy_payments' AND payment.id = a."entityId"
  LEFT JOIN shift_assignments payment_assignment ON payment_assignment.id = payment."shiftAssignmentId"
)
`;

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function madridStart(date: string): Date {
  try {
    return madridLocalToUtc(date, "00:00");
  } catch (error) {
    if (error instanceof MadridTimeError) {
      throw new HTTPException(400, { message: error.message });
    }

    throw error;
  }
}

function whereSql(query: AuditLogListQuery): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`TRUE`];

  if (query.search) {
    const term = `%${escapeLike(query.search)}%`;
    parts.push(Prisma.sql`(
      COALESCE(r."actorName", '') ILIKE ${term} ESCAPE '\\'
      OR COALESCE(r."actorEmail", '') ILIKE ${term} ESCAPE '\\'
      OR r.action ILIKE ${term} ESCAPE '\\'
      OR r."entityType" ILIKE ${term} ESCAPE '\\'
      OR r."entityId" ILIKE ${term} ESCAPE '\\'
    )`);
  }

  if (query.actorUserId) {
    parts.push(Prisma.sql`r."actorUserId" = ${query.actorUserId}`);
  }

  if (query.action) {
    parts.push(Prisma.sql`r.action = ${query.action}`);
  }

  if (query.entityType) {
    parts.push(Prisma.sql`r."entityType" = ${query.entityType}`);
  }

  if (query.glovoAccountId) {
    parts.push(Prisma.sql`r."glovoAccountId" = ${query.glovoAccountId}`);
  }

  if (query.from) {
    parts.push(Prisma.sql`r."createdAt" >= ${madridStart(query.from)}`);
  }

  if (query.to) {
    parts.push(Prisma.sql`r."createdAt" < ${madridStart(addCalendarDays(query.to, 1))}`);
  }

  if (query.from && query.to && query.from > query.to) {
    throw new HTTPException(400, { message: "The start date must be on or before the end date." });
  }

  return Prisma.join(parts, " AND ");
}

function redact(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redact(item));
  }

  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};

    for (const [key, nested] of Object.entries(value)) {
      if (secretKeys.has(key.toLowerCase())) {
        continue;
      }

      output[key] = redact(nested);
    }

    return output;
  }

  return value;
}

function asIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toSummary(row: RawAudit): AuditLogSummary {
  return {
    id: row.id,
    actorUserId: row.actorUserId,
    actorName: row.actorName,
    actorEmail: row.actorEmail,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    glovoAccountId: row.glovoAccountId,
    glovoAccountLabel: row.glovoAccountLabel,
    shiftId: row.shiftId,
    shiftAssignmentId: row.shiftAssignmentId,
    workReportId: row.workReportId,
    scheduleWeekId: row.scheduleWeekId,
    financialPeriodId: row.financialPeriodId,
    createdAt: asIso(row.createdAt),
  };
}

const selectList = Prisma.sql`
  SELECT
    r.id,
    r."actorUserId",
    r."actorName",
    r."actorEmail",
    r.action,
    r."entityType",
    r."entityId",
    r."glovoAccountId",
    g.label AS "glovoAccountLabel",
    r."shiftId",
    r."shiftAssignmentId",
    r."workReportId",
    r."scheduleWeekId",
    r."financialPeriodId",
    r."createdAt",
    r.before,
    r.after
  FROM resolved r
  LEFT JOIN glovo_accounts g ON g.id = r."glovoAccountId"
`;

export const auditLogService = {
  list: async (query: AuditLogListQuery) => {
    await requireAdminId();
    const { skip, take, page, limit } = getPaginationQuery(query);
    const where = whereSql(query);
    const [rows, totals] = await Promise.all([
      prisma.$queryRaw<RawAudit[]>`
        ${resolvedCte}
        ${selectList}
        WHERE ${where}
        ORDER BY r."createdAt" DESC, r.id DESC
        LIMIT ${take} OFFSET ${skip}
      `,
      prisma.$queryRaw<Array<{ total: number }>>`
        ${resolvedCte}
        SELECT COUNT(*)::int AS total
        FROM resolved r
        LEFT JOIN glovo_accounts g ON g.id = r."glovoAccountId"
        WHERE ${where}
      `,
    ]);

    return {
      data: rows.map(toSummary),
      meta: {
        page,
        limit,
        total: Number(totals[0]?.total ?? 0),
      },
    };
  },

  get: async (id: string): Promise<AuditLogDetail> => {
    await requireAdminId();
    const rows = await prisma.$queryRaw<RawAudit[]>`
      ${resolvedCte}
      ${selectList}
      WHERE r.id = ${id}
      LIMIT 1
    `;
    const row = rows[0];

    if (!row) {
      throw new HTTPException(404, { message: "Audit log not found" });
    }

    return {
      ...toSummary(row),
      before: redact(row.before),
      after: redact(row.after),
    };
  },
};
