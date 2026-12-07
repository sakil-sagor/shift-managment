-- Phase 8 ledger shape and period void. Do not apply without explicit approval.
-- Depends on 20261207213000_phase8_finance_enums being committed first.
-- Replaces functions only. It does not drop checks, exclusion constraints, or triggers.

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
  original_report text;
  original_allocation text;
  fund_kind "FundKind";
  fund_glovo_account text;
  shift_glovo_account text;
  period_glovo_account text;
  allocation_member text;
  wallet_member text;
  settlement_wallet text;
  expense_fund text;
  expense_glovo_account text;
BEGIN
  IF NEW."entryType" IN (
    'settlement_reversal'::"LedgerEntryType",
    'expense_reversal'::"LedgerEntryType",
    'rental_allocation_reversal'::"LedgerEntryType",
    'reserve_allocation_reversal'::"LedgerEntryType",
    'maintenance_allocation_reversal'::"LedgerEntryType",
    'remaining_allocation_reversal'::"LedgerEntryType",
    'remaining_distribution_reversal'::"LedgerEntryType",
    'profit_distribution_reversal'::"LedgerEntryType"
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
      "fundAccountId",
      "workReportId",
      "distributionAllocationId"
      INTO
        original_amount,
        original_type,
        original_settlement,
        original_expense,
        original_wallet,
        original_fund,
        original_report,
        original_allocation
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
    ELSIF NEW."entryType" = 'profit_distribution_reversal'::"LedgerEntryType" THEN
      IF original_type IS DISTINCT FROM 'profit_distribution'::"LedgerEntryType"
         OR NEW."distributionAllocationId" IS NULL
         OR NEW."distributionAllocationId" IS DISTINCT FROM original_allocation
         OR NEW."walletId" IS DISTINCT FROM original_wallet
         OR NEW."fundAccountId" IS NOT NULL THEN
        RAISE EXCEPTION 'profit reversal must target the original profit distribution';
      END IF;
    ELSIF NEW."entryType" = 'remaining_distribution_reversal'::"LedgerEntryType" THEN
      IF original_type IS DISTINCT FROM 'remaining_distribution_debit'::"LedgerEntryType"
         OR NEW."distributionAllocationId" IS NULL
         OR NEW."distributionAllocationId" IS DISTINCT FROM original_allocation
         OR NEW."fundAccountId" IS DISTINCT FROM original_fund
         OR NEW."walletId" IS NOT NULL THEN
        RAISE EXCEPTION 'remaining distribution reversal must target the original fund debit';
      END IF;
    ELSE
      IF NEW."fundAccountId" IS DISTINCT FROM original_fund
         OR NEW."workReportId" IS DISTINCT FROM original_report
         OR NEW."walletId" IS NOT NULL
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
         ) THEN
        RAISE EXCEPTION 'fund allocation reversal must target the original allocation';
      END IF;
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
    IF NEW."amountCents" <= 0
       OR NEW."fundAccountId" IS NULL
       OR NEW."walletId" IS NOT NULL
       OR NEW."workReportId" IS NULL
       OR NEW."distributionAllocationId" IS NOT NULL
       OR NEW."expenseId" IS NOT NULL
       OR NEW."paymentSettlementId" IS NOT NULL THEN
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
    IF NEW."amountCents" >= 0
       OR NEW."fundAccountId" IS NULL
       OR NEW."walletId" IS NOT NULL
       OR NEW."distributionAllocationId" IS NULL
       OR NEW."workReportId" IS NOT NULL
       OR NEW."expenseId" IS NOT NULL
       OR NEW."paymentSettlementId" IS NOT NULL THEN
      RAISE EXCEPTION 'remaining distribution debit shape is invalid';
    END IF;

    SELECT kind, "glovoAccountId"
      INTO fund_kind, fund_glovo_account
    FROM "fund_accounts"
    WHERE id = NEW."fundAccountId";

    IF fund_kind IS DISTINCT FROM 'remaining'::"FundKind" THEN
      RAISE EXCEPTION 'remaining distribution debit must target a remaining fund';
    END IF;

    SELECT period."glovoAccountId"
      INTO period_glovo_account
    FROM "financial_distribution_allocations" allocation
    JOIN "financial_periods" period ON period.id = allocation."financialPeriodId"
    WHERE allocation.id = NEW."distributionAllocationId";

    IF period_glovo_account IS DISTINCT FROM fund_glovo_account THEN
      RAISE EXCEPTION 'remaining distribution fund must belong to the period Glovo account';
    END IF;
  ELSIF NEW."entryType" = 'profit_distribution'::"LedgerEntryType" THEN
    IF NEW."amountCents" <= 0
       OR NEW."walletId" IS NULL
       OR NEW."fundAccountId" IS NOT NULL
       OR NEW."workReportId" IS NOT NULL
       OR NEW."expenseId" IS NOT NULL
       OR NEW."paymentSettlementId" IS NOT NULL
       OR NEW."distributionAllocationId" IS NULL THEN
      RAISE EXCEPTION 'profit distribution shape is invalid';
    END IF;

    SELECT "memberProfileId" INTO allocation_member
    FROM "financial_distribution_allocations"
    WHERE id = NEW."distributionAllocationId";

    SELECT "memberProfileId" INTO wallet_member
    FROM "wallets"
    WHERE id = NEW."walletId";

    IF allocation_member IS NULL OR allocation_member IS DISTINCT FROM wallet_member THEN
      RAISE EXCEPTION 'profit distribution wallet must belong to the allocation member';
    END IF;
  ELSIF NEW."entryType" = 'settlement_debit'::"LedgerEntryType" THEN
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

CREATE OR REPLACE FUNCTION rider_financial_periods_void_reversed() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  IF NEW.status = 'voided'::"FinancialPeriodStatus" AND EXISTS (
    SELECT 1
    FROM "ledger_entries" credit
    WHERE credit."entryType" IN (
      'rental_allocation'::"LedgerEntryType",
      'reserve_allocation'::"LedgerEntryType",
      'maintenance_allocation'::"LedgerEntryType",
      'remaining_allocation'::"LedgerEntryType",
      'remaining_distribution_debit'::"LedgerEntryType",
      'profit_distribution'::"LedgerEntryType"
    )
    AND (
      (
        credit."workReportId" IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM "work_reports" report
          WHERE report.id = credit."workReportId"
            AND report."financialPeriodId" = NEW.id
        )
      )
      OR (
        credit."distributionAllocationId" IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM "financial_distribution_allocations" allocation
          WHERE allocation.id = credit."distributionAllocationId"
            AND allocation."financialPeriodId" = NEW.id
        )
      )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM "ledger_entries" reversal
      WHERE reversal."reversesEntryId" = credit.id
    )
  ) THEN
    RAISE EXCEPTION 'voided financial period must reverse every posted ledger entry';
  END IF;

  RETURN NULL;
END;
$fn$;
