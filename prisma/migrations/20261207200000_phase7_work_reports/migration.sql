-- Phase 7 work reports.
-- Prisma diff also wanted to drop and recreate shift_assignments_one_open.
-- That index already matches the schema, so this migration leaves it in place.
-- Phase 2 exclusion constraints, checks, and triggers are not dropped.

BEGIN;

ALTER TABLE "work_reports" ALTER COLUMN "financialRuleId" DROP NOT NULL;

ALTER TABLE "work_report_revisions" ALTER COLUMN "financialRuleId" DROP NOT NULL;

ALTER TABLE "work_reports" ADD COLUMN "reviewNote" TEXT;

ALTER TABLE "work_report_revisions" ADD COLUMN "reviewNote" TEXT;

ALTER TABLE "work_reports"
  ADD CONSTRAINT "work_reports_review_note_chk"
  CHECK (
    "reviewNote" IS NULL
    OR char_length("reviewNote") BETWEEN 1 AND 500
  );

ALTER TABLE "work_report_revisions"
  ADD CONSTRAINT "work_report_revisions_review_note_chk"
  CHECK (
    "reviewNote" IS NULL
    OR char_length("reviewNote") BETWEEN 1 AND 500
  );

ALTER TABLE "work_reports" DROP CONSTRAINT "work_reports_measures_chk";

ALTER TABLE "work_reports"
  ADD CONSTRAINT "work_reports_measures_chk"
  CHECK (
    "status" IS NOT NULL
    AND "actualStartsAt" IS NOT NULL
    AND "actualEndsAt" IS NOT NULL
    AND "actualEndsAt" > "actualStartsAt"
    AND "minutesWorked" IS NOT NULL AND "minutesWorked" > 0
    AND "completedOrders" IS NOT NULL AND "completedOrders" >= 0
    AND "cancelledOrders" IS NOT NULL AND "cancelledOrders" >= 0
    AND ("grossEarningsCents" IS NULL OR "grossEarningsCents" >= 0)
    AND ("tipsCents" IS NULL OR "tipsCents" >= 0)
    AND ("reportedExpenseCents" IS NULL OR "reportedExpenseCents" >= 0)
  );

ALTER TABLE "work_report_revisions" DROP CONSTRAINT "work_report_revisions_measures_chk";

ALTER TABLE "work_report_revisions"
  ADD CONSTRAINT "work_report_revisions_measures_chk"
  CHECK (
    "status" IS NOT NULL
    AND "actualStartsAt" IS NOT NULL
    AND "actualEndsAt" IS NOT NULL
    AND "actualEndsAt" > "actualStartsAt"
    AND "minutesWorked" IS NOT NULL AND "minutesWorked" > 0
    AND "completedOrders" IS NOT NULL AND "completedOrders" >= 0
    AND "cancelledOrders" IS NOT NULL AND "cancelledOrders" >= 0
    AND ("grossEarningsCents" IS NULL OR "grossEarningsCents" >= 0)
    AND ("tipsCents" IS NULL OR "tipsCents" >= 0)
    AND ("reportedExpenseCents" IS NULL OR "reportedExpenseCents" >= 0)
  );

ALTER TABLE "work_reports" DROP CONSTRAINT "work_reports_accepted_allocation_chk";

ALTER TABLE "work_reports"
  ADD CONSTRAINT "work_reports_accepted_allocation_chk"
  CHECK (
    "status" IS NOT NULL
    AND (
      "status" <> 'accepted'::"WorkReportStatus"
      OR (
        "rentalCents" IS NULL
        AND "reserveCents" IS NULL
        AND "maintenanceCents" IS NULL
        AND "remainingCents" IS NULL
        AND ("grossEarningsCents" IS NULL OR "grossEarningsCents" >= 0)
      )
      OR (
        "grossEarningsCents" IS NOT NULL
        AND "grossEarningsCents" >= 0
        AND "rentalCents" IS NOT NULL
        AND "reserveCents" IS NOT NULL
        AND "maintenanceCents" IS NOT NULL
        AND "remainingCents" IS NOT NULL
        AND "rentalCents" >= 0
        AND "reserveCents" >= 0
        AND "maintenanceCents" >= 0
        AND "remainingCents" >= 0
        AND ("rentalCents" + "reserveCents" + "maintenanceCents" + "remainingCents") = "grossEarningsCents"
      )
    )
  );

ALTER TABLE "work_report_revisions" DROP CONSTRAINT "work_report_revisions_allocation_chk";

ALTER TABLE "work_report_revisions"
  ADD CONSTRAINT "work_report_revisions_allocation_chk"
  CHECK (
    "status" IS NOT NULL
    AND (
      "status" <> 'accepted'::"WorkReportStatus"
      OR (
        "rentalCents" IS NULL
        AND "reserveCents" IS NULL
        AND "maintenanceCents" IS NULL
        AND "remainingCents" IS NULL
        AND ("grossEarningsCents" IS NULL OR "grossEarningsCents" >= 0)
      )
      OR (
        "grossEarningsCents" IS NOT NULL
        AND "grossEarningsCents" >= 0
        AND "rentalCents" IS NOT NULL
        AND "reserveCents" IS NOT NULL
        AND "maintenanceCents" IS NOT NULL
        AND "remainingCents" IS NOT NULL
        AND "rentalCents" >= 0
        AND "reserveCents" >= 0
        AND "maintenanceCents" >= 0
        AND "remainingCents" >= 0
        AND ("rentalCents" + "reserveCents" + "maintenanceCents" + "remainingCents") = "grossEarningsCents"
      )
    )
  );

CREATE OR REPLACE FUNCTION rider_assert_work_report_rule_account(
  rule_id text,
  assignment_id text
) RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  rule_account text;
  shift_account text;
BEGIN
  IF rule_id IS NULL THEN
    RETURN;
  END IF;

  SELECT "glovoAccountId" INTO rule_account
  FROM "financial_rules"
  WHERE id = rule_id;

  SELECT "glovoAccountId" INTO shift_account
  FROM "shift_assignments"
  WHERE id = assignment_id;

  IF rule_account IS NULL OR rule_account IS DISTINCT FROM shift_account THEN
    RAISE EXCEPTION 'work report rule must belong to the shift Glovo account';
  END IF;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_insert_work_report_revision(
  report "work_reports",
  revision_number integer
) RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO "work_report_revisions" (
    id,
    "workReportId",
    "revisionNumber",
    "actualStartsAt",
    "actualEndsAt",
    "minutesWorked",
    "completedOrders",
    "cancelledOrders",
    "grossEarningsCents",
    "tipsCents",
    "reportedExpenseCents",
    "rentalCents",
    "reserveCents",
    "maintenanceCents",
    "remainingCents",
    status,
    notes,
    "reviewNote",
    "financialRuleId",
    "editedByUserId"
  ) VALUES (
    rider_generate_ulid(),
    report.id,
    revision_number,
    report."actualStartsAt",
    report."actualEndsAt",
    report."minutesWorked",
    report."completedOrders",
    report."cancelledOrders",
    report."grossEarningsCents",
    report."tipsCents",
    report."reportedExpenseCents",
    report."rentalCents",
    report."reserveCents",
    report."maintenanceCents",
    report."remainingCents",
    report.status,
    report.notes,
    report."reviewNote",
    report."financialRuleId",
    rider_app_user_id()
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_work_reports_before_update() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  next_revision integer;
BEGIN
  PERFORM rider_assert_work_report_rule_account(NEW."financialRuleId", NEW."shiftAssignmentId");

  IF NEW."shiftAssignmentId" IS DISTINCT FROM OLD."shiftAssignmentId" THEN
    RAISE EXCEPTION 'work report assignment cannot change';
  END IF;

  IF OLD.status = 'accepted'::"WorkReportStatus" THEN
    IF NEW.status IS DISTINCT FROM 'accepted'::"WorkReportStatus"
       OR NEW."grossEarningsCents" IS DISTINCT FROM OLD."grossEarningsCents"
       OR NEW."tipsCents" IS DISTINCT FROM OLD."tipsCents"
       OR NEW."reportedExpenseCents" IS DISTINCT FROM OLD."reportedExpenseCents"
       OR NEW."minutesWorked" IS DISTINCT FROM OLD."minutesWorked"
       OR NEW."actualStartsAt" IS DISTINCT FROM OLD."actualStartsAt"
       OR NEW."actualEndsAt" IS DISTINCT FROM OLD."actualEndsAt"
       OR NEW."completedOrders" IS DISTINCT FROM OLD."completedOrders"
       OR NEW."cancelledOrders" IS DISTINCT FROM OLD."cancelledOrders"
       OR NEW.notes IS DISTINCT FROM OLD.notes
       OR NEW."reviewNote" IS DISTINCT FROM OLD."reviewNote"
       OR NEW."reviewedAt" IS DISTINCT FROM OLD."reviewedAt"
       OR NEW."reviewedByUserId" IS DISTINCT FROM OLD."reviewedByUserId"
       OR NEW."submittedAt" IS DISTINCT FROM OLD."submittedAt"
       OR (OLD."financialRuleId" IS NOT NULL AND NEW."financialRuleId" IS DISTINCT FROM OLD."financialRuleId")
       OR (OLD."financialPeriodId" IS NOT NULL AND NEW."financialPeriodId" IS DISTINCT FROM OLD."financialPeriodId")
       OR (OLD."rentalCents" IS NOT NULL AND NEW."rentalCents" IS DISTINCT FROM OLD."rentalCents")
       OR (OLD."reserveCents" IS NOT NULL AND NEW."reserveCents" IS DISTINCT FROM OLD."reserveCents")
       OR (OLD."maintenanceCents" IS NOT NULL AND NEW."maintenanceCents" IS DISTINCT FROM OLD."maintenanceCents")
       OR (OLD."remainingCents" IS NOT NULL AND NEW."remainingCents" IS DISTINCT FROM OLD."remainingCents") THEN
      RAISE EXCEPTION 'accepted report financial snapshot is immutable';
    END IF;
  END IF;

  SELECT COALESCE(MAX("revisionNumber"), 0) + 1
    INTO next_revision
  FROM "work_report_revisions"
  WHERE "workReportId" = OLD.id;

  PERFORM rider_insert_work_report_revision(OLD, next_revision);
  RETURN NEW;
END;
$fn$;

COMMIT;
