-- Drop financial rules and financial periods domain objects.
-- Leaves FundKind / LedgerEntryType enum labels in place for historical ledger rows and funds.

BEGIN;

-- 1) Remove period-posted ledger rows (and their reversals) before dropping FKs/tables.
DO $disable$
BEGIN
  ALTER TABLE "ledger_entries" DISABLE TRIGGER USER;
EXCEPTION
  WHEN undefined_object THEN
    NULL;
END;
$disable$;

DELETE FROM "ledger_entries" AS reversal
WHERE reversal."reversesEntryId" IN (
  SELECT credit.id
  FROM "ledger_entries" AS credit
  WHERE credit."distributionAllocationId" IS NOT NULL
     OR credit."entryType" IN (
       'rental_allocation'::"LedgerEntryType",
       'reserve_allocation'::"LedgerEntryType",
       'maintenance_allocation'::"LedgerEntryType",
       'remaining_allocation'::"LedgerEntryType",
       'remaining_distribution_debit'::"LedgerEntryType",
       'profit_distribution'::"LedgerEntryType",
       'rental_allocation_reversal'::"LedgerEntryType",
       'reserve_allocation_reversal'::"LedgerEntryType",
       'maintenance_allocation_reversal'::"LedgerEntryType",
       'remaining_allocation_reversal'::"LedgerEntryType",
       'remaining_distribution_reversal'::"LedgerEntryType",
       'profit_distribution_reversal'::"LedgerEntryType"
     )
);

DELETE FROM "ledger_entries"
WHERE "distributionAllocationId" IS NOT NULL
   OR "entryType" IN (
     'rental_allocation'::"LedgerEntryType",
     'reserve_allocation'::"LedgerEntryType",
     'maintenance_allocation'::"LedgerEntryType",
     'remaining_allocation'::"LedgerEntryType",
     'remaining_distribution_debit'::"LedgerEntryType",
     'profit_distribution'::"LedgerEntryType",
     'rental_allocation_reversal'::"LedgerEntryType",
     'reserve_allocation_reversal'::"LedgerEntryType",
     'maintenance_allocation_reversal'::"LedgerEntryType",
     'remaining_allocation_reversal'::"LedgerEntryType",
     'remaining_distribution_reversal'::"LedgerEntryType",
     'profit_distribution_reversal'::"LedgerEntryType"
   );

SELECT set_config('app.ledger_posting', '1', true);

UPDATE "fund_accounts" AS fund
SET "cachedBalanceCents" = COALESCE((
  SELECT SUM(entry."amountCents")
  FROM "ledger_entries" AS entry
  WHERE entry."fundAccountId" = fund.id
), 0);

UPDATE "wallets" AS wallet
SET "cachedBalanceCents" = COALESCE((
  SELECT SUM(entry."amountCents")
  FROM "ledger_entries" AS entry
  WHERE entry."walletId" = wallet.id
), 0);

DO $enable$
BEGIN
  ALTER TABLE "ledger_entries" ENABLE TRIGGER USER;
EXCEPTION
  WHEN undefined_object THEN
    NULL;
END;
$enable$;

-- 2) Drop period/rule triggers.
DROP TRIGGER IF EXISTS "financial_rules_append_only" ON "financial_rules";
DROP TRIGGER IF EXISTS "financial_periods_guard" ON "financial_periods";
DROP TRIGGER IF EXISTS "financial_periods_void_reversed" ON "financial_periods";
DROP TRIGGER IF EXISTS "distribution_allocations_frozen" ON "financial_distribution_allocations";

-- 3) Drop ledger allocation FK/column.
ALTER TABLE "ledger_entries" DROP CONSTRAINT IF EXISTS "ledger_entries_distributionAllocationId_fkey";
DROP INDEX IF EXISTS "ledger_entries_distributionAllocationId_idx";
ALTER TABLE "ledger_entries" DROP COLUMN IF EXISTS "distributionAllocationId";

-- 4) Drop allocation / period / rule tables (after clearing report FKs in step 5 first for periods/rules).
-- Clear work report FKs before dropping parent tables.
ALTER TABLE "work_reports" DROP CONSTRAINT IF EXISTS "work_reports_financialPeriodId_fkey";
ALTER TABLE "work_reports" DROP CONSTRAINT IF EXISTS "work_reports_financialRuleId_fkey";
ALTER TABLE "work_report_revisions" DROP CONSTRAINT IF EXISTS "work_report_revisions_financialRuleId_fkey";

DROP TABLE IF EXISTS "financial_distribution_allocations";
DROP TABLE IF EXISTS "financial_periods";
DROP TABLE IF EXISTS "financial_rules";

-- 5) Drop rule/period/cents columns from reports.
ALTER TABLE "work_reports" DROP CONSTRAINT IF EXISTS "work_reports_accepted_allocation_chk";
DROP INDEX IF EXISTS "work_reports_financialRuleId_idx";
DROP INDEX IF EXISTS "work_reports_financialPeriodId_idx";
ALTER TABLE "work_reports"
  DROP COLUMN IF EXISTS "financialRuleId",
  DROP COLUMN IF EXISTS "financialPeriodId",
  DROP COLUMN IF EXISTS "rentalCents",
  DROP COLUMN IF EXISTS "reserveCents",
  DROP COLUMN IF EXISTS "maintenanceCents",
  DROP COLUMN IF EXISTS "remainingCents";

ALTER TABLE "work_report_revisions" DROP CONSTRAINT IF EXISTS "work_report_revisions_allocation_chk";
DROP INDEX IF EXISTS "work_report_revisions_financialRuleId_idx";
ALTER TABLE "work_report_revisions"
  DROP COLUMN IF EXISTS "financialRuleId",
  DROP COLUMN IF EXISTS "rentalCents",
  DROP COLUMN IF EXISTS "reserveCents",
  DROP COLUMN IF EXISTS "maintenanceCents",
  DROP COLUMN IF EXISTS "remainingCents";

-- 6) Drop exclusive enums.
DROP TYPE IF EXISTS "DistributionMethod";
DROP TYPE IF EXISTS "FinancialPeriodStatus";

-- 7) Rebuild simpler CHECKs without allocation cents.
ALTER TABLE "work_reports"
  ADD CONSTRAINT "work_reports_accepted_allocation_chk"
  CHECK (
    "status" IS NOT NULL
    AND (
      "status" <> 'accepted'::"WorkReportStatus"
      OR ("grossEarningsCents" IS NULL OR "grossEarningsCents" >= 0)
    )
  );

ALTER TABLE "work_report_revisions"
  ADD CONSTRAINT "work_report_revisions_allocation_chk"
  CHECK (
    "status" IS NOT NULL
    AND (
      "status" <> 'accepted'::"WorkReportStatus"
      OR ("grossEarningsCents" IS NULL OR "grossEarningsCents" >= 0)
    )
  );

-- 8) Replace work-report + ledger functions without rule/period/cents.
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
    status,
    notes,
    "reviewNote",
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
    report.status,
    report.notes,
    report."reviewNote",
    rider_app_user_id()
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_work_reports_before_insert() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_work_reports_before_update() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  next_revision integer;
BEGIN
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
       OR NEW."submittedAt" IS DISTINCT FROM OLD."submittedAt" THEN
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

CREATE OR REPLACE FUNCTION rider_ledger_entries_shape() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  original_amount integer;
  original_type "LedgerEntryType";
  original_settlement text;
  original_expense text;
  original_wallet text;
  original_fund text;
  fund_glovo_account text;
  settlement_wallet text;
  expense_fund text;
  expense_glovo_account text;
BEGIN
  IF NEW."entryType" IN (
    'settlement_reversal'::"LedgerEntryType",
    'expense_reversal'::"LedgerEntryType"
  ) THEN
    IF NEW."reversesEntryId" IS NULL THEN
      RAISE EXCEPTION 'reversal entries must set reversesEntryId';
    END IF;

    SELECT
      "amountCents",
      "entryType",
      "paymentSettlementId",
      "expenseId",
      "walletId",
      "fundAccountId"
      INTO
        original_amount,
        original_type,
        original_settlement,
        original_expense,
        original_wallet,
        original_fund
    FROM "ledger_entries"
    WHERE id = NEW."reversesEntryId";

    IF NOT FOUND THEN
      RAISE EXCEPTION 'ledger reversal target % does not exist', NEW."reversesEntryId";
    END IF;

    IF NEW."amountCents" <> -1 * original_amount THEN
      RAISE EXCEPTION 'reversal amount must negate the original ledger amount';
    END IF;

    IF NEW."entryType" = 'settlement_reversal'::"LedgerEntryType" THEN
      IF original_type IS DISTINCT FROM 'settlement_debit'::"LedgerEntryType"
         OR NEW."paymentSettlementId" IS NULL
         OR NEW."paymentSettlementId" IS DISTINCT FROM original_settlement
         OR NEW."walletId" IS DISTINCT FROM original_wallet
         OR NEW."fundAccountId" IS NOT NULL THEN
        RAISE EXCEPTION 'settlement reversal must target the original settlement debit';
      END IF;
    ELSIF NEW."entryType" = 'expense_reversal'::"LedgerEntryType" THEN
      IF original_type IS DISTINCT FROM 'expense_debit'::"LedgerEntryType"
         OR NEW."expenseId" IS NULL
         OR NEW."expenseId" IS DISTINCT FROM original_expense
         OR NEW."fundAccountId" IS DISTINCT FROM original_fund
         OR NEW."walletId" IS NOT NULL THEN
        RAISE EXCEPTION 'expense reversal must target the original expense debit';
      END IF;
    END IF;

    RETURN NEW;
  ELSIF NEW."reversesEntryId" IS NOT NULL THEN
    RAISE EXCEPTION 'only reversal entry types can set reversesEntryId';
  END IF;

  IF NEW."entryType" = 'settlement_debit'::"LedgerEntryType" THEN
    IF NEW."amountCents" >= 0
       OR NEW."walletId" IS NULL
       OR NEW."paymentSettlementId" IS NULL
       OR NEW."fundAccountId" IS NOT NULL THEN
      RAISE EXCEPTION 'settlement debit shape is invalid';
    END IF;

    SELECT "walletId" INTO settlement_wallet
    FROM "payment_settlements"
    WHERE id = NEW."paymentSettlementId";

    IF settlement_wallet IS DISTINCT FROM NEW."walletId" THEN
      RAISE EXCEPTION 'settlement debit must target the settlement wallet';
    END IF;
  ELSIF NEW."entryType" = 'expense_debit'::"LedgerEntryType" THEN
    IF NEW."amountCents" >= 0
       OR NEW."fundAccountId" IS NULL
       OR NEW."expenseId" IS NULL
       OR NEW."walletId" IS NOT NULL THEN
      RAISE EXCEPTION 'expense debit shape is invalid';
    END IF;

    SELECT "fundAccountId", "glovoAccountId"
      INTO expense_fund, expense_glovo_account
    FROM "expenses"
    WHERE id = NEW."expenseId";

    SELECT "glovoAccountId" INTO fund_glovo_account
    FROM "fund_accounts"
    WHERE id = NEW."fundAccountId";

    IF expense_fund IS NULL
       OR expense_fund IS DISTINCT FROM NEW."fundAccountId"
       OR fund_glovo_account IS DISTINCT FROM expense_glovo_account THEN
      RAISE EXCEPTION 'expense debit fund must belong to the expense Glovo account';
    END IF;
  END IF;

  RETURN NEW;
END;
$fn$;

-- 9) Drop period-only helper functions.
DROP FUNCTION IF EXISTS rider_assert_work_report_rule_account(text, text);
DROP FUNCTION IF EXISTS rider_financial_periods_guard();
DROP FUNCTION IF EXISTS rider_financial_periods_void_reversed();
DROP FUNCTION IF EXISTS rider_allocations_frozen();

COMMIT;
