-- Drop wallets, expenses, and payment settlements.
-- Ledger becomes fund-account only.

BEGIN;

-- 1) Delete wallet/settlement/expense ledger rows (and their reversals).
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
  SELECT original.id
  FROM "ledger_entries" AS original
  WHERE original."walletId" IS NOT NULL
     OR original."expenseId" IS NOT NULL
     OR original."paymentSettlementId" IS NOT NULL
     OR original."entryType" IN (
       'profit_distribution'::"LedgerEntryType",
       'profit_distribution_reversal'::"LedgerEntryType",
       'settlement_debit'::"LedgerEntryType",
       'settlement_reversal'::"LedgerEntryType",
       'expense_debit'::"LedgerEntryType",
       'expense_reversal'::"LedgerEntryType"
     )
);

DELETE FROM "ledger_entries"
WHERE "walletId" IS NOT NULL
   OR "expenseId" IS NOT NULL
   OR "paymentSettlementId" IS NOT NULL
   OR "entryType" IN (
     'profit_distribution'::"LedgerEntryType",
     'profit_distribution_reversal'::"LedgerEntryType",
     'settlement_debit'::"LedgerEntryType",
     'settlement_reversal'::"LedgerEntryType",
     'expense_debit'::"LedgerEntryType",
     'expense_reversal'::"LedgerEntryType"
   );

SELECT set_config('app.ledger_posting', '1', true);

UPDATE "fund_accounts" AS fund
SET "cachedBalanceCents" = COALESCE((
  SELECT SUM(entry."amountCents")
  FROM "ledger_entries" AS entry
  WHERE entry."fundAccountId" = fund.id
), 0);

DO $enable$
BEGIN
  ALTER TABLE "ledger_entries" ENABLE TRIGGER USER;
EXCEPTION
  WHEN undefined_object THEN
    NULL;
END;
$enable$;

-- 2) Drop expense / wallet triggers before tables.
DROP TRIGGER IF EXISTS "expenses_shape" ON "expenses";
DROP TRIGGER IF EXISTS "wallets_balance_guard" ON "wallets";

-- 3) Drop ledger FKs/indexes that point at wallets / expenses / settlements.
ALTER TABLE "ledger_entries" DROP CONSTRAINT IF EXISTS "ledger_entries_walletId_fkey";
ALTER TABLE "ledger_entries" DROP CONSTRAINT IF EXISTS "ledger_entries_expenseId_fkey";
ALTER TABLE "ledger_entries" DROP CONSTRAINT IF EXISTS "ledger_entries_paymentSettlementId_fkey";
ALTER TABLE "ledger_entries" DROP CONSTRAINT IF EXISTS "ledger_entries_one_account_chk";
DROP INDEX IF EXISTS "ledger_entries_walletId_postedAt_idx";
DROP INDEX IF EXISTS "ledger_entries_expenseId_idx";
DROP INDEX IF EXISTS "ledger_entries_paymentSettlementId_idx";

-- 4) Drop dependent tables (settlements before wallets; expenses before funds FKs already cleared).
DROP TABLE IF EXISTS "payment_settlements";
DROP TABLE IF EXISTS "expenses";
DROP TABLE IF EXISTS "wallets";

-- 5) Drop settlement / expense / wallet columns from ledger and require fundAccountId.
ALTER TABLE "ledger_entries"
  DROP COLUMN IF EXISTS "walletId",
  DROP COLUMN IF EXISTS "expenseId",
  DROP COLUMN IF EXISTS "paymentSettlementId";

ALTER TABLE "ledger_entries"
  ALTER COLUMN "fundAccountId" SET NOT NULL;

-- 6) Drop exclusive enums.
DROP TYPE IF EXISTS "SettlementStatus";
DROP TYPE IF EXISTS "SettlementMethod";

-- 7) Recreate LedgerEntryType without wallet/settlement/expense labels.
CREATE TYPE "LedgerEntryType_new" AS ENUM (
  'rental_allocation',
  'reserve_allocation',
  'maintenance_allocation',
  'remaining_allocation',
  'remaining_distribution_debit',
  'rental_allocation_reversal',
  'reserve_allocation_reversal',
  'maintenance_allocation_reversal',
  'remaining_allocation_reversal',
  'remaining_distribution_reversal'
);

ALTER TABLE "ledger_entries"
  ALTER COLUMN "entryType" TYPE "LedgerEntryType_new"
  USING ("entryType"::text::"LedgerEntryType_new");

DROP TYPE "LedgerEntryType";
ALTER TYPE "LedgerEntryType_new" RENAME TO "LedgerEntryType";

-- 8) Fund-only ledger shape + cache apply + balance guard.
CREATE OR REPLACE FUNCTION rider_ledger_entries_shape() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  original_amount integer;
  original_type "LedgerEntryType";
  original_fund text;
  original_report text;
  fund_kind "FundKind";
  fund_glovo_account text;
  shift_glovo_account text;
BEGIN
  IF NEW."fundAccountId" IS NULL THEN
    RAISE EXCEPTION 'ledger entries must target a fund account';
  END IF;

  IF NEW."entryType" IN (
    'rental_allocation_reversal'::"LedgerEntryType",
    'reserve_allocation_reversal'::"LedgerEntryType",
    'maintenance_allocation_reversal'::"LedgerEntryType",
    'remaining_allocation_reversal'::"LedgerEntryType",
    'remaining_distribution_reversal'::"LedgerEntryType"
  ) THEN
    IF NEW."reversesEntryId" IS NULL THEN
      RAISE EXCEPTION 'reversal entries must set reversesEntryId';
    END IF;

    SELECT
      "amountCents",
      "entryType",
      "fundAccountId",
      "workReportId"
      INTO
        original_amount,
        original_type,
        original_fund,
        original_report
    FROM "ledger_entries"
    WHERE id = NEW."reversesEntryId";

    IF NOT FOUND THEN
      RAISE EXCEPTION 'ledger reversal target % does not exist', NEW."reversesEntryId";
    END IF;

    IF NEW."amountCents" <> -1 * original_amount THEN
      RAISE EXCEPTION 'reversal amount must negate the original ledger amount';
    END IF;

    IF NEW."fundAccountId" IS DISTINCT FROM original_fund
       OR NEW."workReportId" IS DISTINCT FROM original_report
       OR (
         NEW."entryType" = 'rental_allocation_reversal'::"LedgerEntryType"
         AND original_type IS DISTINCT FROM 'rental_allocation'::"LedgerEntryType"
       )
       OR (
         NEW."entryType" = 'reserve_allocation_reversal'::"LedgerEntryType"
         AND original_type IS DISTINCT FROM 'reserve_allocation'::"LedgerEntryType"
       )
       OR (
         NEW."entryType" = 'maintenance_allocation_reversal'::"LedgerEntryType"
         AND original_type IS DISTINCT FROM 'maintenance_allocation'::"LedgerEntryType"
       )
       OR (
         NEW."entryType" = 'remaining_allocation_reversal'::"LedgerEntryType"
         AND original_type IS DISTINCT FROM 'remaining_allocation'::"LedgerEntryType"
       )
       OR (
         NEW."entryType" = 'remaining_distribution_reversal'::"LedgerEntryType"
         AND original_type IS DISTINCT FROM 'remaining_distribution_debit'::"LedgerEntryType"
       ) THEN
      RAISE EXCEPTION 'fund allocation reversal must target the original allocation';
    END IF;

    RETURN NEW;
  ELSIF NEW."reversesEntryId" IS NOT NULL THEN
    RAISE EXCEPTION 'only reversal entry types can set reversesEntryId';
  END IF;

  IF NEW."entryType" IN (
    'rental_allocation'::"LedgerEntryType",
    'reserve_allocation'::"LedgerEntryType",
    'maintenance_allocation'::"LedgerEntryType",
    'remaining_allocation'::"LedgerEntryType"
  ) THEN
    IF NEW."amountCents" <= 0 OR NEW."workReportId" IS NULL THEN
      RAISE EXCEPTION 'fund allocation shape is invalid';
    END IF;

    SELECT kind, "glovoAccountId"
      INTO fund_kind, fund_glovo_account
    FROM "fund_accounts"
    WHERE id = NEW."fundAccountId";

    IF NEW."entryType" = 'rental_allocation'::"LedgerEntryType"
       AND fund_kind IS DISTINCT FROM 'rental'::"FundKind" THEN
      RAISE EXCEPTION 'rental_allocation must target a rental fund';
    END IF;

    IF NEW."entryType" = 'reserve_allocation'::"LedgerEntryType"
       AND fund_kind IS DISTINCT FROM 'reserve'::"FundKind" THEN
      RAISE EXCEPTION 'reserve_allocation must target a reserve fund';
    END IF;

    IF NEW."entryType" = 'maintenance_allocation'::"LedgerEntryType"
       AND fund_kind IS DISTINCT FROM 'maintenance'::"FundKind" THEN
      RAISE EXCEPTION 'maintenance_allocation must target a maintenance fund';
    END IF;

    IF NEW."entryType" = 'remaining_allocation'::"LedgerEntryType"
       AND fund_kind IS DISTINCT FROM 'remaining'::"FundKind" THEN
      RAISE EXCEPTION 'remaining_allocation must target a remaining fund';
    END IF;

    SELECT assignment."glovoAccountId"
      INTO shift_glovo_account
    FROM "work_reports" report
    JOIN "shift_assignments" assignment ON assignment.id = report."shiftAssignmentId"
    WHERE report.id = NEW."workReportId";

    IF shift_glovo_account IS DISTINCT FROM fund_glovo_account THEN
      RAISE EXCEPTION 'fund allocation account must match the shift Glovo account';
    END IF;
  ELSIF NEW."entryType" = 'remaining_distribution_debit'::"LedgerEntryType" THEN
    IF NEW."amountCents" >= 0 THEN
      RAISE EXCEPTION 'remaining distribution debit shape is invalid';
    END IF;

    SELECT kind INTO fund_kind
    FROM "fund_accounts"
    WHERE id = NEW."fundAccountId";

    IF fund_kind IS DISTINCT FROM 'remaining'::"FundKind" THEN
      RAISE EXCEPTION 'remaining distribution debit must target a remaining fund';
    END IF;
  END IF;

  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_ledger_entries_apply_cache() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  next_balance integer;
BEGIN
  SELECT "cachedBalanceCents" INTO next_balance
  FROM "fund_accounts"
  WHERE id = NEW."fundAccountId"
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'fund account % does not exist', NEW."fundAccountId";
  END IF;

  next_balance := next_balance + NEW."amountCents";
  IF next_balance < 0 THEN
    RAISE EXCEPTION 'fund balance cannot be negative';
  END IF;

  PERFORM set_config('app.ledger_posting', '1', true);
  UPDATE "fund_accounts"
  SET "cachedBalanceCents" = next_balance,
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE id = NEW."fundAccountId";
  PERFORM set_config('app.ledger_posting', '', true);

  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_balance_cache_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  IF NEW."glovoAccountId" IS DISTINCT FROM OLD."glovoAccountId"
     OR NEW.kind IS DISTINCT FROM OLD.kind THEN
    RAISE EXCEPTION 'fund account identity is immutable';
  END IF;

  IF NEW."cachedBalanceCents" IS DISTINCT FROM OLD."cachedBalanceCents"
     AND current_setting('app.ledger_posting', true) IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION '% balance can change only through a ledger entry', TG_TABLE_NAME;
  END IF;

  RETURN NEW;
END;
$fn$;

DROP FUNCTION IF EXISTS rider_expenses_shape();

COMMIT;
