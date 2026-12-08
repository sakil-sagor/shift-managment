-- AlterEnum
ALTER TYPE "WorkReportStatus" ADD VALUE IF NOT EXISTS 'draft';

-- AlterTable
ALTER TABLE "work_reports" ALTER COLUMN "submittedAt" DROP NOT NULL;
ALTER TABLE "work_reports" ALTER COLUMN "submittedAt" DROP DEFAULT;

-- Backfill draft reports for approved proxy assignments without a report
INSERT INTO "work_reports" (
  "id",
  "shiftAssignmentId",
  "actualStartsAt",
  "actualEndsAt",
  "minutesWorked",
  "completedOrders",
  "cancelledOrders",
  "status",
  "submittedAt",
  "createdAt",
  "updatedAt"
)
SELECT
  rider_generate_ulid(),
  a.id,
  a."startsAt",
  a."endsAt",
  GREATEST(
    1,
    FLOOR(EXTRACT(EPOCH FROM (a."endsAt" - a."startsAt")) / 60)::int
  ),
  0,
  0,
  'draft'::"WorkReportStatus",
  NULL,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "shift_assignments" a
LEFT JOIN "work_reports" r ON r."shiftAssignmentId" = a.id
WHERE a.status = 'approved'::"AssignmentStatus"
  AND a."proxyWorkerId" IS NOT NULL
  AND a."memberProfileId" IS NULL
  AND r.id IS NULL
  AND (a."startsAt" AT TIME ZONE 'Europe/Madrid')::date
      = (a."endsAt" AT TIME ZONE 'Europe/Madrid')::date;
