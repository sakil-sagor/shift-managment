BEGIN;

-- CreateEnum
CREATE TYPE "MemberStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "GlovoAccountStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "ProxyWorkerStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "ScheduleWeekStatus" AS ENUM ('draft', 'published', 'closed');

-- CreateEnum
CREATE TYPE "ShiftStatus" AS ENUM ('scheduled', 'cancelled');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('requested', 'approved', 'rejected', 'cancelled');

-- CreateEnum
CREATE TYPE "WorkReportStatus" AS ENUM ('submitted', 'accepted', 'rejected');

-- CreateEnum
CREATE TYPE "DistributionMethod" AS ENUM ('equal', 'hours', 'custom');

-- CreateEnum
CREATE TYPE "FinancialPeriodStatus" AS ENUM ('open', 'calculated', 'posted', 'voided');

-- CreateEnum
CREATE TYPE "FundKind" AS ENUM ('reserve', 'maintenance');

-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('reserve_allocation', 'maintenance_allocation', 'profit_distribution', 'settlement_debit', 'settlement_reversal', 'expense_debit', 'expense_reversal');

-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('pending', 'posted', 'voided');

-- CreateEnum
CREATE TYPE "SettlementMethod" AS ENUM ('cash', 'bank', 'transfer', 'other');

-- CreateEnum
CREATE TYPE "ProxyPaymentStatus" AS ENUM ('pending', 'paid', 'voided');

-- CreateTable
CREATE TABLE "glovo_accounts" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "externalCourierId" TEXT,
    "loginUsername" TEXT,
    "credentialCiphertext" TEXT,
    "credentialUpdatedAt" TIMESTAMPTZ(3),
    "status" "GlovoAccountStatus" NOT NULL DEFAULT 'active',
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "glovo_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_rules" (
    "id" TEXT NOT NULL,
    "glovoAccountId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "rentalShareBps" INTEGER NOT NULL,
    "reserveShareBps" INTEGER NOT NULL,
    "maintenanceShareBps" INTEGER NOT NULL,
    "remainingShareBps" INTEGER NOT NULL,
    "effectiveFrom" TIMESTAMPTZ(3) NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "phone" TEXT,
    "status" "MemberStatus" NOT NULL DEFAULT 'active',
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "member_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proxy_workers" (
    "id" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "phone" TEXT,
    "notes" TEXT,
    "status" "ProxyWorkerStatus" NOT NULL DEFAULT 'active',
    "userId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "proxy_workers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proxy_worker_rates" (
    "id" TEXT NOT NULL,
    "proxyWorkerId" TEXT NOT NULL,
    "hourlyRateCents" INTEGER NOT NULL,
    "effectiveFrom" TIMESTAMPTZ(3) NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proxy_worker_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedule_weeks" (
    "id" TEXT NOT NULL,
    "weekStart" DATE NOT NULL,
    "status" "ScheduleWeekStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "schedule_weeks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shifts" (
    "id" TEXT NOT NULL,
    "scheduleWeekId" TEXT NOT NULL,
    "glovoAccountId" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "ShiftStatus" NOT NULL DEFAULT 'scheduled',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_assignments" (
    "id" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "memberProfileId" TEXT,
    "proxyWorkerId" TEXT,
    "assigneeKey" TEXT NOT NULL,
    "glovoAccountId" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'requested',
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedByUserId" TEXT,
    "decisionNote" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shift_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_reports" (
    "id" TEXT NOT NULL,
    "shiftAssignmentId" TEXT NOT NULL,
    "financialRuleId" TEXT NOT NULL,
    "financialPeriodId" TEXT,
    "actualStartsAt" TIMESTAMPTZ(3) NOT NULL,
    "actualEndsAt" TIMESTAMPTZ(3) NOT NULL,
    "minutesWorked" INTEGER NOT NULL,
    "completedOrders" INTEGER NOT NULL,
    "cancelledOrders" INTEGER NOT NULL,
    "grossEarningsCents" INTEGER,
    "tipsCents" INTEGER,
    "reportedExpenseCents" INTEGER,
    "rentalCents" INTEGER,
    "reserveCents" INTEGER,
    "maintenanceCents" INTEGER,
    "remainingCents" INTEGER,
    "status" "WorkReportStatus" NOT NULL DEFAULT 'submitted',
    "notes" TEXT,
    "submittedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),
    "reviewedByUserId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "work_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_report_revisions" (
    "id" TEXT NOT NULL,
    "workReportId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "actualStartsAt" TIMESTAMPTZ(3) NOT NULL,
    "actualEndsAt" TIMESTAMPTZ(3) NOT NULL,
    "minutesWorked" INTEGER NOT NULL,
    "completedOrders" INTEGER NOT NULL,
    "cancelledOrders" INTEGER NOT NULL,
    "grossEarningsCents" INTEGER,
    "tipsCents" INTEGER,
    "reportedExpenseCents" INTEGER,
    "rentalCents" INTEGER,
    "reserveCents" INTEGER,
    "maintenanceCents" INTEGER,
    "remainingCents" INTEGER,
    "status" "WorkReportStatus" NOT NULL,
    "notes" TEXT,
    "financialRuleId" TEXT NOT NULL,
    "editedByUserId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_report_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_periods" (
    "id" TEXT NOT NULL,
    "glovoAccountId" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "FinancialPeriodStatus" NOT NULL DEFAULT 'open',
    "distributionMethod" "DistributionMethod" NOT NULL,
    "remainingPoolCents" INTEGER,
    "totalApprovedMinutes" INTEGER,
    "eligibleMemberCount" INTEGER,
    "calculationSnapshot" JSONB,
    "createdByUserId" TEXT NOT NULL,
    "postedAt" TIMESTAMPTZ(3),
    "voidedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "financial_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_distribution_allocations" (
    "id" TEXT NOT NULL,
    "financialPeriodId" TEXT NOT NULL,
    "memberProfileId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "distributionMethod" "DistributionMethod" NOT NULL,
    "shareBps" INTEGER,
    "approvedMinutes" INTEGER,
    "calculationSnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_distribution_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallets" (
    "id" TEXT NOT NULL,
    "memberProfileId" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "cachedBalanceCents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fund_accounts" (
    "id" TEXT NOT NULL,
    "glovoAccountId" TEXT NOT NULL,
    "kind" "FundKind" NOT NULL,
    "cachedBalanceCents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fund_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" TEXT NOT NULL,
    "walletId" TEXT,
    "fundAccountId" TEXT,
    "amountCents" INTEGER NOT NULL,
    "entryType" "LedgerEntryType" NOT NULL,
    "workReportId" TEXT,
    "distributionAllocationId" TEXT,
    "paymentSettlementId" TEXT,
    "expenseId" TEXT,
    "reversesEntryId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "memo" TEXT,
    "postedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_settlements" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" "SettlementStatus" NOT NULL DEFAULT 'pending',
    "method" "SettlementMethod" NOT NULL,
    "externalReference" TEXT,
    "notes" TEXT,
    "postedAt" TIMESTAMPTZ(3),
    "voidedAt" TIMESTAMPTZ(3),
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proxy_payments" (
    "id" TEXT NOT NULL,
    "proxyWorkerId" TEXT NOT NULL,
    "shiftAssignmentId" TEXT NOT NULL,
    "workReportId" TEXT NOT NULL,
    "hourlyRateCents" INTEGER NOT NULL,
    "minutesWorked" INTEGER NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" "ProxyPaymentStatus" NOT NULL DEFAULT 'pending',
    "calculatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMPTZ(3),
    "voidedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "proxy_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proxy_payment_events" (
    "id" TEXT NOT NULL,
    "proxyPaymentId" TEXT NOT NULL,
    "status" "ProxyPaymentStatus" NOT NULL,
    "hourlyRateCents" INTEGER NOT NULL,
    "minutesWorked" INTEGER NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "note" TEXT,
    "actorUserId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proxy_payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" TEXT NOT NULL,
    "glovoAccountId" TEXT,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "incurredAt" TIMESTAMPTZ(3) NOT NULL,
    "evidenceReference" TEXT,
    "fundAccountId" TEXT,
    "proxyPaymentId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "glovo_accounts_externalCourierId_key" ON "glovo_accounts"("externalCourierId");

-- CreateIndex
CREATE UNIQUE INDEX "glovo_accounts_loginUsername_key" ON "glovo_accounts"("loginUsername");

-- CreateIndex
CREATE INDEX "glovo_accounts_status_idx" ON "glovo_accounts"("status");

-- CreateIndex
CREATE INDEX "financial_rules_createdByUserId_idx" ON "financial_rules"("createdByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "financial_rules_glovoAccountId_version_key" ON "financial_rules"("glovoAccountId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "financial_rules_glovoAccountId_effectiveFrom_key" ON "financial_rules"("glovoAccountId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "member_profiles_userId_key" ON "member_profiles"("userId");

-- CreateIndex
CREATE INDEX "member_profiles_status_idx" ON "member_profiles"("status");

-- CreateIndex
CREATE UNIQUE INDEX "proxy_workers_userId_key" ON "proxy_workers"("userId");

-- CreateIndex
CREATE INDEX "proxy_workers_status_idx" ON "proxy_workers"("status");

-- CreateIndex
CREATE INDEX "proxy_worker_rates_createdByUserId_idx" ON "proxy_worker_rates"("createdByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "proxy_worker_rates_proxyWorkerId_effectiveFrom_key" ON "proxy_worker_rates"("proxyWorkerId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "schedule_weeks_weekStart_key" ON "schedule_weeks"("weekStart");

-- CreateIndex
CREATE INDEX "schedule_weeks_status_weekStart_idx" ON "schedule_weeks"("status", "weekStart");

-- CreateIndex
CREATE INDEX "schedule_weeks_createdByUserId_idx" ON "schedule_weeks"("createdByUserId");

-- CreateIndex
CREATE INDEX "shifts_scheduleWeekId_startsAt_idx" ON "shifts"("scheduleWeekId", "startsAt");

-- CreateIndex
CREATE INDEX "shifts_glovoAccountId_startsAt_idx" ON "shifts"("glovoAccountId", "startsAt");

-- CreateIndex
CREATE INDEX "shifts_status_startsAt_idx" ON "shifts"("status", "startsAt");

-- CreateIndex
CREATE INDEX "shift_assignments_shiftId_status_idx" ON "shift_assignments"("shiftId", "status");

-- CreateIndex
CREATE INDEX "shift_assignments_memberProfileId_status_idx" ON "shift_assignments"("memberProfileId", "status");

-- CreateIndex
CREATE INDEX "shift_assignments_proxyWorkerId_status_idx" ON "shift_assignments"("proxyWorkerId", "status");

-- CreateIndex
CREATE INDEX "shift_assignments_glovoAccountId_status_startsAt_idx" ON "shift_assignments"("glovoAccountId", "status", "startsAt");

-- CreateIndex
CREATE INDEX "shift_assignments_assigneeKey_status_startsAt_idx" ON "shift_assignments"("assigneeKey", "status", "startsAt");

-- CreateIndex
CREATE INDEX "shift_assignments_reviewedByUserId_idx" ON "shift_assignments"("reviewedByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "shift_assignments_one_approved" ON "shift_assignments"("shiftId") WHERE (status = 'approved');

-- CreateIndex
CREATE UNIQUE INDEX "shift_assignments_one_open" ON "shift_assignments"("shiftId", "assigneeKey") WHERE (status IN ('requested', 'approved'));

-- CreateIndex
CREATE UNIQUE INDEX "work_reports_shiftAssignmentId_key" ON "work_reports"("shiftAssignmentId");

-- CreateIndex
CREATE INDEX "work_reports_financialRuleId_idx" ON "work_reports"("financialRuleId");

-- CreateIndex
CREATE INDEX "work_reports_financialPeriodId_idx" ON "work_reports"("financialPeriodId");

-- CreateIndex
CREATE INDEX "work_reports_status_submittedAt_idx" ON "work_reports"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "work_reports_reviewedByUserId_idx" ON "work_reports"("reviewedByUserId");

-- CreateIndex
CREATE INDEX "work_reports_actualStartsAt_idx" ON "work_reports"("actualStartsAt");

-- CreateIndex
CREATE INDEX "work_report_revisions_editedByUserId_idx" ON "work_report_revisions"("editedByUserId");

-- CreateIndex
CREATE INDEX "work_report_revisions_financialRuleId_idx" ON "work_report_revisions"("financialRuleId");

-- CreateIndex
CREATE UNIQUE INDEX "work_report_revisions_workReportId_revisionNumber_key" ON "work_report_revisions"("workReportId", "revisionNumber");

-- CreateIndex
CREATE INDEX "financial_periods_glovoAccountId_startsAt_idx" ON "financial_periods"("glovoAccountId", "startsAt");

-- CreateIndex
CREATE INDEX "financial_periods_status_idx" ON "financial_periods"("status");

-- CreateIndex
CREATE INDEX "financial_periods_createdByUserId_idx" ON "financial_periods"("createdByUserId");

-- CreateIndex
CREATE INDEX "financial_distribution_allocations_memberProfileId_idx" ON "financial_distribution_allocations"("memberProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "financial_distribution_allocations_financialPeriodId_member_key" ON "financial_distribution_allocations"("financialPeriodId", "memberProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "wallets_memberProfileId_key" ON "wallets"("memberProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "fund_accounts_glovoAccountId_kind_key" ON "fund_accounts"("glovoAccountId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entries_reversesEntryId_key" ON "ledger_entries"("reversesEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entries_idempotencyKey_key" ON "ledger_entries"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ledger_entries_walletId_postedAt_idx" ON "ledger_entries"("walletId", "postedAt");

-- CreateIndex
CREATE INDEX "ledger_entries_fundAccountId_postedAt_idx" ON "ledger_entries"("fundAccountId", "postedAt");

-- CreateIndex
CREATE INDEX "ledger_entries_workReportId_idx" ON "ledger_entries"("workReportId");

-- CreateIndex
CREATE INDEX "ledger_entries_distributionAllocationId_idx" ON "ledger_entries"("distributionAllocationId");

-- CreateIndex
CREATE INDEX "ledger_entries_paymentSettlementId_idx" ON "ledger_entries"("paymentSettlementId");

-- CreateIndex
CREATE INDEX "ledger_entries_expenseId_idx" ON "ledger_entries"("expenseId");

-- CreateIndex
CREATE INDEX "ledger_entries_entryType_postedAt_idx" ON "ledger_entries"("entryType", "postedAt");

-- CreateIndex
CREATE INDEX "payment_settlements_walletId_status_idx" ON "payment_settlements"("walletId", "status");

-- CreateIndex
CREATE INDEX "payment_settlements_createdByUserId_idx" ON "payment_settlements"("createdByUserId");

-- CreateIndex
CREATE INDEX "payment_settlements_status_postedAt_idx" ON "payment_settlements"("status", "postedAt");

-- CreateIndex
CREATE UNIQUE INDEX "proxy_payments_shiftAssignmentId_key" ON "proxy_payments"("shiftAssignmentId");

-- CreateIndex
CREATE UNIQUE INDEX "proxy_payments_workReportId_key" ON "proxy_payments"("workReportId");

-- CreateIndex
CREATE INDEX "proxy_payments_proxyWorkerId_status_idx" ON "proxy_payments"("proxyWorkerId", "status");

-- CreateIndex
CREATE INDEX "proxy_payment_events_proxyPaymentId_createdAt_idx" ON "proxy_payment_events"("proxyPaymentId", "createdAt");

-- CreateIndex
CREATE INDEX "proxy_payment_events_actorUserId_idx" ON "proxy_payment_events"("actorUserId");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_proxyPaymentId_key" ON "expenses"("proxyPaymentId");

-- CreateIndex
CREATE INDEX "expenses_glovoAccountId_incurredAt_idx" ON "expenses"("glovoAccountId", "incurredAt");

-- CreateIndex
CREATE INDEX "expenses_fundAccountId_idx" ON "expenses"("fundAccountId");

-- CreateIndex
CREATE INDEX "expenses_createdByUserId_idx" ON "expenses"("createdByUserId");

-- CreateIndex
CREATE INDEX "expenses_category_incurredAt_idx" ON "expenses"("category", "incurredAt");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_actorUserId_createdAt_idx" ON "audit_logs"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "financial_rules" ADD CONSTRAINT "financial_rules_glovoAccountId_fkey" FOREIGN KEY ("glovoAccountId") REFERENCES "glovo_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_rules" ADD CONSTRAINT "financial_rules_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_profiles" ADD CONSTRAINT "member_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxy_workers" ADD CONSTRAINT "proxy_workers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxy_worker_rates" ADD CONSTRAINT "proxy_worker_rates_proxyWorkerId_fkey" FOREIGN KEY ("proxyWorkerId") REFERENCES "proxy_workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxy_worker_rates" ADD CONSTRAINT "proxy_worker_rates_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_weeks" ADD CONSTRAINT "schedule_weeks_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_scheduleWeekId_fkey" FOREIGN KEY ("scheduleWeekId") REFERENCES "schedule_weeks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_glovoAccountId_fkey" FOREIGN KEY ("glovoAccountId") REFERENCES "glovo_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_memberProfileId_fkey" FOREIGN KEY ("memberProfileId") REFERENCES "member_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_proxyWorkerId_fkey" FOREIGN KEY ("proxyWorkerId") REFERENCES "proxy_workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_glovoAccountId_fkey" FOREIGN KEY ("glovoAccountId") REFERENCES "glovo_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_reports" ADD CONSTRAINT "work_reports_shiftAssignmentId_fkey" FOREIGN KEY ("shiftAssignmentId") REFERENCES "shift_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_reports" ADD CONSTRAINT "work_reports_financialRuleId_fkey" FOREIGN KEY ("financialRuleId") REFERENCES "financial_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_reports" ADD CONSTRAINT "work_reports_financialPeriodId_fkey" FOREIGN KEY ("financialPeriodId") REFERENCES "financial_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_reports" ADD CONSTRAINT "work_reports_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_report_revisions" ADD CONSTRAINT "work_report_revisions_workReportId_fkey" FOREIGN KEY ("workReportId") REFERENCES "work_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_report_revisions" ADD CONSTRAINT "work_report_revisions_financialRuleId_fkey" FOREIGN KEY ("financialRuleId") REFERENCES "financial_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_report_revisions" ADD CONSTRAINT "work_report_revisions_editedByUserId_fkey" FOREIGN KEY ("editedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_periods" ADD CONSTRAINT "financial_periods_glovoAccountId_fkey" FOREIGN KEY ("glovoAccountId") REFERENCES "glovo_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_periods" ADD CONSTRAINT "financial_periods_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_distribution_allocations" ADD CONSTRAINT "financial_distribution_allocations_financialPeriodId_fkey" FOREIGN KEY ("financialPeriodId") REFERENCES "financial_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_distribution_allocations" ADD CONSTRAINT "financial_distribution_allocations_memberProfileId_fkey" FOREIGN KEY ("memberProfileId") REFERENCES "member_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_memberProfileId_fkey" FOREIGN KEY ("memberProfileId") REFERENCES "member_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fund_accounts" ADD CONSTRAINT "fund_accounts_glovoAccountId_fkey" FOREIGN KEY ("glovoAccountId") REFERENCES "glovo_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_fundAccountId_fkey" FOREIGN KEY ("fundAccountId") REFERENCES "fund_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_workReportId_fkey" FOREIGN KEY ("workReportId") REFERENCES "work_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_distributionAllocationId_fkey" FOREIGN KEY ("distributionAllocationId") REFERENCES "financial_distribution_allocations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_paymentSettlementId_fkey" FOREIGN KEY ("paymentSettlementId") REFERENCES "payment_settlements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_reversesEntryId_fkey" FOREIGN KEY ("reversesEntryId") REFERENCES "ledger_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_settlements" ADD CONSTRAINT "payment_settlements_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_settlements" ADD CONSTRAINT "payment_settlements_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxy_payments" ADD CONSTRAINT "proxy_payments_proxyWorkerId_fkey" FOREIGN KEY ("proxyWorkerId") REFERENCES "proxy_workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxy_payments" ADD CONSTRAINT "proxy_payments_shiftAssignmentId_fkey" FOREIGN KEY ("shiftAssignmentId") REFERENCES "shift_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxy_payments" ADD CONSTRAINT "proxy_payments_workReportId_fkey" FOREIGN KEY ("workReportId") REFERENCES "work_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxy_payment_events" ADD CONSTRAINT "proxy_payment_events_proxyPaymentId_fkey" FOREIGN KEY ("proxyPaymentId") REFERENCES "proxy_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxy_payment_events" ADD CONSTRAINT "proxy_payment_events_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_glovoAccountId_fkey" FOREIGN KEY ("glovoAccountId") REFERENCES "glovo_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_fundAccountId_fkey" FOREIGN KEY ("fundAccountId") REFERENCES "fund_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_proxyPaymentId_fkey" FOREIGN KEY ("proxyPaymentId") REFERENCES "proxy_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Custom constraints and triggers. Prisma cannot express exclusion constraints,
-- NULL-safe checks, or append-only guards. This block stays inside the migration transaction.

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE OR REPLACE FUNCTION rider_generate_ulid() RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = public
AS $fn$
DECLARE
  alphabet text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  chars text := '';
  n numeric;
  i integer;
BEGIN
  n := floor(extract(epoch FROM clock_timestamp()) * 1000);
  FOR i IN 1..10 LOOP
    chars := substr(alphabet, (mod(n, 32))::integer + 1, 1) || chars;
    n := floor(n / 32);
  END LOOP;

  FOR i IN 1..16 LOOP
    chars := chars || substr(alphabet, floor(random() * 32)::integer + 1, 1);
  END LOOP;

  RETURN chars;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_app_user_id() RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN NULLIF(current_setting('app.user_id', true), '');
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_reject_mutation() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$fn$;

ALTER TABLE "glovo_accounts"
  ADD CONSTRAINT "glovo_accounts_credential_pair_chk"
  CHECK (
    (
      "loginUsername" IS NULL
      AND "credentialCiphertext" IS NULL
      AND "credentialUpdatedAt" IS NULL
    )
    OR (
      "loginUsername" IS NOT NULL
      AND length(btrim("loginUsername")) > 0
      AND "credentialCiphertext" IS NOT NULL
      AND length("credentialCiphertext") > 0
      AND "credentialUpdatedAt" IS NOT NULL
    )
  );

ALTER TABLE "schedule_weeks"
  ADD CONSTRAINT "schedule_weeks_monday_chk"
  CHECK ("weekStart" IS NOT NULL AND EXTRACT(ISODOW FROM "weekStart") = 1);

ALTER TABLE "shifts"
  ADD CONSTRAINT "shifts_time_order_chk"
  CHECK ("startsAt" IS NOT NULL AND "endsAt" IS NOT NULL AND "endsAt" > "startsAt");

ALTER TABLE "shift_assignments"
  ADD CONSTRAINT "shift_assignments_one_owner_chk"
  CHECK (
    (
      "memberProfileId" IS NOT NULL
      AND "proxyWorkerId" IS NULL
      AND "assigneeKey" IS NOT NULL
      AND "assigneeKey" = ('member:' || "memberProfileId")
    )
    OR (
      "proxyWorkerId" IS NOT NULL
      AND "memberProfileId" IS NULL
      AND "assigneeKey" IS NOT NULL
      AND "assigneeKey" = ('proxy:' || "proxyWorkerId")
    )
  );

ALTER TABLE "shift_assignments"
  ADD CONSTRAINT "shift_assignments_time_order_chk"
  CHECK ("startsAt" IS NOT NULL AND "endsAt" IS NOT NULL AND "endsAt" > "startsAt");

ALTER TABLE "financial_rules"
  ADD CONSTRAINT "financial_rules_bps_chk"
  CHECK (
    "rentalShareBps" IS NOT NULL
    AND "reserveShareBps" IS NOT NULL
    AND "maintenanceShareBps" IS NOT NULL
    AND "remainingShareBps" IS NOT NULL
    AND "rentalShareBps" BETWEEN 0 AND 10000
    AND "reserveShareBps" BETWEEN 0 AND 10000
    AND "maintenanceShareBps" BETWEEN 0 AND 10000
    AND "remainingShareBps" BETWEEN 0 AND 10000
    AND ("rentalShareBps" + "reserveShareBps" + "maintenanceShareBps" + "remainingShareBps") = 10000
  );

ALTER TABLE "work_reports"
  ADD CONSTRAINT "work_reports_measures_chk"
  CHECK (
    "status" IS NOT NULL
    AND "actualStartsAt" IS NOT NULL
    AND "actualEndsAt" IS NOT NULL
    AND "actualEndsAt" > "actualStartsAt"
    AND "minutesWorked" IS NOT NULL AND "minutesWorked" >= 0
    AND "completedOrders" IS NOT NULL AND "completedOrders" >= 0
    AND "cancelledOrders" IS NOT NULL AND "cancelledOrders" >= 0
    AND ("grossEarningsCents" IS NULL OR "grossEarningsCents" >= 0)
    AND ("tipsCents" IS NULL OR "tipsCents" >= 0)
    AND ("reportedExpenseCents" IS NULL OR "reportedExpenseCents" >= 0)
  );

ALTER TABLE "work_reports"
  ADD CONSTRAINT "work_reports_accepted_allocation_chk"
  CHECK (
    "status" IS NOT NULL
    AND (
      "status" <> 'accepted'::"WorkReportStatus"
      OR (
        "grossEarningsCents" IS NULL
        AND "rentalCents" IS NULL
        AND "reserveCents" IS NULL
        AND "maintenanceCents" IS NULL
        AND "remainingCents" IS NULL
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

ALTER TABLE "work_report_revisions"
  ADD CONSTRAINT "work_report_revisions_measures_chk"
  CHECK (
    "status" IS NOT NULL
    AND "actualStartsAt" IS NOT NULL
    AND "actualEndsAt" IS NOT NULL
    AND "actualEndsAt" > "actualStartsAt"
    AND "minutesWorked" IS NOT NULL AND "minutesWorked" >= 0
    AND "completedOrders" IS NOT NULL AND "completedOrders" >= 0
    AND "cancelledOrders" IS NOT NULL AND "cancelledOrders" >= 0
    AND ("grossEarningsCents" IS NULL OR "grossEarningsCents" >= 0)
    AND ("tipsCents" IS NULL OR "tipsCents" >= 0)
    AND ("reportedExpenseCents" IS NULL OR "reportedExpenseCents" >= 0)
  );

ALTER TABLE "work_report_revisions"
  ADD CONSTRAINT "work_report_revisions_allocation_chk"
  CHECK (
    "status" IS NOT NULL
    AND (
      "status" <> 'accepted'::"WorkReportStatus"
      OR (
        "grossEarningsCents" IS NULL
        AND "rentalCents" IS NULL
        AND "reserveCents" IS NULL
        AND "maintenanceCents" IS NULL
        AND "remainingCents" IS NULL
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

ALTER TABLE "financial_periods"
  ADD CONSTRAINT "financial_periods_time_chk"
  CHECK ("startsAt" IS NOT NULL AND "endsAt" IS NOT NULL AND "endsAt" > "startsAt");

ALTER TABLE "financial_periods"
  ADD CONSTRAINT "financial_periods_pool_chk"
  CHECK (
    "status" IS NOT NULL
    AND (
      "status" NOT IN ('calculated'::"FinancialPeriodStatus", 'posted'::"FinancialPeriodStatus")
      OR ("remainingPoolCents" IS NOT NULL AND "remainingPoolCents" >= 0)
    )
  );

ALTER TABLE "financial_distribution_allocations"
  ADD CONSTRAINT "distribution_amount_chk"
  CHECK ("amountCents" IS NOT NULL AND "amountCents" >= 0);

ALTER TABLE "financial_distribution_allocations"
  ADD CONSTRAINT "distribution_basis_chk"
  CHECK (
    ("distributionMethod" = 'equal'::"DistributionMethod" AND "shareBps" IS NOT NULL AND "shareBps" BETWEEN 0 AND 10000)
    OR ("distributionMethod" = 'custom'::"DistributionMethod" AND "shareBps" IS NOT NULL AND "shareBps" BETWEEN 0 AND 10000)
    OR ("distributionMethod" = 'hours'::"DistributionMethod" AND "approvedMinutes" IS NOT NULL AND "approvedMinutes" >= 0)
  );

ALTER TABLE "wallets"
  ADD CONSTRAINT "wallets_eur_chk"
  CHECK (
    "memberProfileId" IS NOT NULL
    AND "currency" IS NOT NULL
    AND "currency" = 'EUR'
    AND "cachedBalanceCents" IS NOT NULL
    AND "cachedBalanceCents" >= 0
  );

ALTER TABLE "fund_accounts"
  ADD CONSTRAINT "fund_accounts_balance_chk"
  CHECK ("cachedBalanceCents" IS NOT NULL AND "cachedBalanceCents" >= 0);

ALTER TABLE "ledger_entries"
  ADD CONSTRAINT "ledger_entries_amount_chk"
  CHECK ("amountCents" IS NOT NULL AND "amountCents" <> 0);

ALTER TABLE "ledger_entries"
  ADD CONSTRAINT "ledger_entries_one_account_chk"
  CHECK (
    ("walletId" IS NOT NULL AND "fundAccountId" IS NULL)
    OR ("fundAccountId" IS NOT NULL AND "walletId" IS NULL)
  );

ALTER TABLE "payment_settlements"
  ADD CONSTRAINT "payment_settlements_amount_chk"
  CHECK ("amountCents" IS NOT NULL AND "amountCents" > 0);

ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_amount_chk"
  CHECK ("amountCents" IS NOT NULL AND "amountCents" > 0);

ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_fund_account_chk"
  CHECK ("fundAccountId" IS NULL OR "glovoAccountId" IS NOT NULL);

ALTER TABLE "proxy_worker_rates"
  ADD CONSTRAINT "proxy_worker_rates_amount_chk"
  CHECK ("hourlyRateCents" IS NOT NULL AND "hourlyRateCents" >= 0);

ALTER TABLE "proxy_payments"
  ADD CONSTRAINT "proxy_payments_amount_chk"
  CHECK (
    "hourlyRateCents" IS NOT NULL AND "hourlyRateCents" >= 0
    AND "minutesWorked" IS NOT NULL AND "minutesWorked" >= 0
    AND "amountCents" IS NOT NULL AND "amountCents" >= 0
  );

ALTER TABLE "proxy_payment_events"
  ADD CONSTRAINT "proxy_payment_events_amount_chk"
  CHECK (
    "hourlyRateCents" IS NOT NULL AND "hourlyRateCents" >= 0
    AND "minutesWorked" IS NOT NULL AND "minutesWorked" >= 0
    AND "amountCents" IS NOT NULL AND "amountCents" >= 0
  );

ALTER TABLE "shifts"
  ADD CONSTRAINT "shifts_no_account_overlap"
  EXCLUDE USING gist (
    "glovoAccountId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE ("status" <> 'cancelled'::"ShiftStatus");

ALTER TABLE "shift_assignments"
  ADD CONSTRAINT "shift_assignments_no_assignee_overlap"
  EXCLUDE USING gist (
    "assigneeKey" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE ("status" IN ('requested'::"AssignmentStatus", 'approved'::"AssignmentStatus"));

ALTER TABLE "financial_periods"
  ADD CONSTRAINT "financial_periods_no_overlap"
  EXCLUDE USING gist (
    "glovoAccountId" WITH =,
    tstzrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE ("status" <> 'voided'::"FinancialPeriodStatus");

CREATE OR REPLACE FUNCTION rider_shift_assignments_copy() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  shift_start timestamptz;
  shift_end timestamptz;
  shift_account text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."memberProfileId" IS DISTINCT FROM OLD."memberProfileId"
       OR NEW."proxyWorkerId" IS DISTINCT FROM OLD."proxyWorkerId"
       OR NEW."assigneeKey" IS DISTINCT FROM OLD."assigneeKey"
       OR NEW."shiftId" IS DISTINCT FROM OLD."shiftId" THEN
      RAISE EXCEPTION 'assignment owner and shift cannot change';
    END IF;
  END IF;

  SELECT "startsAt", "endsAt", "glovoAccountId"
    INTO shift_start, shift_end, shift_account
  FROM "shifts"
  WHERE id = NEW."shiftId";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'shift % does not exist', NEW."shiftId";
  END IF;

  NEW."startsAt" := shift_start;
  NEW."endsAt" := shift_end;
  NEW."glovoAccountId" := shift_account;
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_shifts_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  IF NEW."startsAt" IS NOT DISTINCT FROM OLD."startsAt"
     AND NEW."endsAt" IS NOT DISTINCT FROM OLD."endsAt"
     AND NEW."glovoAccountId" IS NOT DISTINCT FROM OLD."glovoAccountId" THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "shift_assignments" assignment
    JOIN "work_reports" report ON report."shiftAssignmentId" = assignment.id
    WHERE assignment."shiftId" = NEW.id
      AND report.status = 'accepted'::"WorkReportStatus"
  ) THEN
    RAISE EXCEPTION 'cannot move a shift that has an accepted report';
  END IF;

  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_shifts_refresh_assignments() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  IF NEW."startsAt" IS NOT DISTINCT FROM OLD."startsAt"
     AND NEW."endsAt" IS NOT DISTINCT FROM OLD."endsAt"
     AND NEW."glovoAccountId" IS NOT DISTINCT FROM OLD."glovoAccountId" THEN
    RETURN NEW;
  END IF;

  UPDATE "shift_assignments"
  SET "startsAt" = NEW."startsAt",
      "endsAt" = NEW."endsAt",
      "glovoAccountId" = NEW."glovoAccountId",
      "updatedAt" = CURRENT_TIMESTAMP
  WHERE "shiftId" = NEW.id
    AND status IN ('requested'::"AssignmentStatus", 'approved'::"AssignmentStatus");

  RETURN NEW;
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
    report."financialRuleId",
    rider_app_user_id()
  );
END;
$fn$;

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

CREATE OR REPLACE FUNCTION rider_work_reports_before_insert() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  PERFORM rider_assert_work_report_rule_account(NEW."financialRuleId", NEW."shiftAssignmentId");
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_work_reports_after_insert() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  PERFORM rider_insert_work_report_revision(NEW, 1);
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
  PERFORM rider_assert_work_report_rule_account(NEW."financialRuleId", NEW."shiftAssignmentId");

  IF NEW."shiftAssignmentId" IS DISTINCT FROM OLD."shiftAssignmentId" THEN
    RAISE EXCEPTION 'work report assignment cannot change';
  END IF;

  IF OLD.status = 'accepted'::"WorkReportStatus" THEN
    IF NEW.status IS DISTINCT FROM 'accepted'::"WorkReportStatus"
       OR NEW."financialRuleId" IS DISTINCT FROM OLD."financialRuleId"
       OR NEW."grossEarningsCents" IS DISTINCT FROM OLD."grossEarningsCents"
       OR NEW."tipsCents" IS DISTINCT FROM OLD."tipsCents"
       OR NEW."reportedExpenseCents" IS DISTINCT FROM OLD."reportedExpenseCents"
       OR NEW."minutesWorked" IS DISTINCT FROM OLD."minutesWorked"
       OR NEW."actualStartsAt" IS DISTINCT FROM OLD."actualStartsAt"
       OR NEW."actualEndsAt" IS DISTINCT FROM OLD."actualEndsAt"
       OR NEW."completedOrders" IS DISTINCT FROM OLD."completedOrders"
       OR NEW."cancelledOrders" IS DISTINCT FROM OLD."cancelledOrders"
       OR NEW."rentalCents" IS DISTINCT FROM OLD."rentalCents"
       OR NEW."reserveCents" IS DISTINCT FROM OLD."reserveCents"
       OR NEW."maintenanceCents" IS DISTINCT FROM OLD."maintenanceCents"
       OR NEW."remainingCents" IS DISTINCT FROM OLD."remainingCents" THEN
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
  fund_kind "FundKind";
  fund_glovo_account text;
  shift_glovo_account text;
  allocation_member text;
  wallet_member text;
  settlement_wallet text;
  expense_fund text;
  expense_glovo_account text;
BEGIN
  IF NEW."entryType" IN ('settlement_reversal'::"LedgerEntryType", 'expense_reversal'::"LedgerEntryType") THEN
    IF NEW."reversesEntryId" IS NULL THEN
      RAISE EXCEPTION 'reversal entries must set reversesEntryId';
    END IF;

    SELECT "amountCents", "entryType", "paymentSettlementId", "expenseId", "walletId", "fundAccountId"
      INTO original_amount, original_type, original_settlement, original_expense, original_wallet, original_fund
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
    ELSE
      IF original_type IS DISTINCT FROM 'expense_debit'::"LedgerEntryType"
         OR NEW."expenseId" IS NULL
         OR NEW."expenseId" IS DISTINCT FROM original_expense
         OR NEW."fundAccountId" IS DISTINCT FROM original_fund
         OR NEW."walletId" IS NOT NULL THEN
        RAISE EXCEPTION 'expense reversal must target the original expense debit';
      END IF;
    END IF;
  ELSIF NEW."reversesEntryId" IS NOT NULL THEN
    RAISE EXCEPTION 'only reversal entry types can set reversesEntryId';
  END IF;

  IF NEW."entryType" IN ('reserve_allocation'::"LedgerEntryType", 'maintenance_allocation'::"LedgerEntryType") THEN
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

    IF NEW."entryType" = 'reserve_allocation'::"LedgerEntryType"
       AND fund_kind IS DISTINCT FROM 'reserve'::"FundKind" THEN
      RAISE EXCEPTION 'reserve_allocation must target a reserve fund';
    END IF;

    IF NEW."entryType" = 'maintenance_allocation'::"LedgerEntryType"
       AND fund_kind IS DISTINCT FROM 'maintenance'::"FundKind" THEN
      RAISE EXCEPTION 'maintenance_allocation must target a maintenance fund';
    END IF;

    SELECT assignment."glovoAccountId"
      INTO shift_glovo_account
    FROM "work_reports" report
    JOIN "shift_assignments" assignment ON assignment.id = report."shiftAssignmentId"
    WHERE report.id = NEW."workReportId";

    IF shift_glovo_account IS DISTINCT FROM fund_glovo_account THEN
      RAISE EXCEPTION 'fund allocation account must match the shift Glovo account';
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

CREATE OR REPLACE FUNCTION rider_ledger_entries_apply_cache() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  next_balance integer;
BEGIN
  IF NEW."walletId" IS NOT NULL THEN
    SELECT "cachedBalanceCents" INTO next_balance
    FROM "wallets"
    WHERE id = NEW."walletId"
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'wallet % does not exist', NEW."walletId";
    END IF;

    next_balance := next_balance + NEW."amountCents";
    IF next_balance < 0 THEN
      RAISE EXCEPTION 'wallet balance cannot be negative';
    END IF;

    PERFORM set_config('app.ledger_posting', '1', true);
    UPDATE "wallets"
    SET "cachedBalanceCents" = next_balance,
        "updatedAt" = CURRENT_TIMESTAMP
    WHERE id = NEW."walletId";
    PERFORM set_config('app.ledger_posting', '', true);
  ELSE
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
  END IF;

  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_balance_cache_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  IF TG_TABLE_NAME = 'wallets' THEN
    IF NEW."memberProfileId" IS DISTINCT FROM OLD."memberProfileId"
       OR NEW.currency IS DISTINCT FROM OLD.currency THEN
      RAISE EXCEPTION 'wallet owner and currency are immutable';
    END IF;
  ELSIF NEW."glovoAccountId" IS DISTINCT FROM OLD."glovoAccountId"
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

CREATE OR REPLACE FUNCTION rider_financial_periods_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  total_amount bigint;
  total_bps bigint;
  allocation_count bigint;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'open'::"FinancialPeriodStatus" THEN
      RAISE EXCEPTION 'only an open financial period can be deleted';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.status <> 'open'::"FinancialPeriodStatus" THEN
    RAISE EXCEPTION 'a financial period must be created open';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'voided'::"FinancialPeriodStatus" THEN
    RAISE EXCEPTION 'a voided financial period is immutable';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'posted'::"FinancialPeriodStatus" THEN
    IF NEW.status = 'posted'::"FinancialPeriodStatus" THEN
      IF NEW."glovoAccountId" IS DISTINCT FROM OLD."glovoAccountId"
         OR NEW."startsAt" IS DISTINCT FROM OLD."startsAt"
         OR NEW."endsAt" IS DISTINCT FROM OLD."endsAt"
         OR NEW."distributionMethod" IS DISTINCT FROM OLD."distributionMethod"
         OR NEW."remainingPoolCents" IS DISTINCT FROM OLD."remainingPoolCents"
         OR NEW."totalApprovedMinutes" IS DISTINCT FROM OLD."totalApprovedMinutes"
         OR NEW."eligibleMemberCount" IS DISTINCT FROM OLD."eligibleMemberCount"
         OR NEW."calculationSnapshot"::text IS DISTINCT FROM OLD."calculationSnapshot"::text
         OR NEW."createdByUserId" IS DISTINCT FROM OLD."createdByUserId"
         OR NEW."postedAt" IS DISTINCT FROM OLD."postedAt"
         OR NEW."voidedAt" IS DISTINCT FROM OLD."voidedAt"
         OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt"
         OR NEW.status IS DISTINCT FROM OLD.status THEN
        RAISE EXCEPTION 'a posted financial period is immutable';
      END IF;
      RETURN NEW;
    END IF;

    IF NEW.status IS DISTINCT FROM 'voided'::"FinancialPeriodStatus" THEN
      RAISE EXCEPTION 'a posted financial period can only be voided';
    END IF;

    IF NEW."voidedAt" IS NULL
       OR NEW."glovoAccountId" IS DISTINCT FROM OLD."glovoAccountId"
       OR NEW."startsAt" IS DISTINCT FROM OLD."startsAt"
       OR NEW."endsAt" IS DISTINCT FROM OLD."endsAt"
       OR NEW."distributionMethod" IS DISTINCT FROM OLD."distributionMethod"
       OR NEW."remainingPoolCents" IS DISTINCT FROM OLD."remainingPoolCents"
       OR NEW."totalApprovedMinutes" IS DISTINCT FROM OLD."totalApprovedMinutes"
       OR NEW."eligibleMemberCount" IS DISTINCT FROM OLD."eligibleMemberCount"
       OR NEW."calculationSnapshot"::text IS DISTINCT FROM OLD."calculationSnapshot"::text
       OR NEW."createdByUserId" IS DISTINCT FROM OLD."createdByUserId"
       OR NEW."postedAt" IS DISTINCT FROM OLD."postedAt"
       OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
      RAISE EXCEPTION 'voiding a financial period cannot change its snapshot';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'open'::"FinancialPeriodStatus"
     AND NEW.status NOT IN ('open'::"FinancialPeriodStatus", 'calculated'::"FinancialPeriodStatus") THEN
    RAISE EXCEPTION 'an open financial period can only move to calculated';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'calculated'::"FinancialPeriodStatus"
     AND NEW.status NOT IN (
       'calculated'::"FinancialPeriodStatus",
       'open'::"FinancialPeriodStatus",
       'posted'::"FinancialPeriodStatus"
     ) THEN
    RAISE EXCEPTION 'a calculated financial period can move to open or posted';
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.status IN ('calculated'::"FinancialPeriodStatus", 'posted'::"FinancialPeriodStatus")
     AND NEW.status IS DISTINCT FROM 'voided'::"FinancialPeriodStatus" THEN
    IF NEW."glovoAccountId" IS DISTINCT FROM OLD."glovoAccountId"
       OR NEW."startsAt" IS DISTINCT FROM OLD."startsAt"
       OR NEW."endsAt" IS DISTINCT FROM OLD."endsAt"
       OR NEW."distributionMethod" IS DISTINCT FROM OLD."distributionMethod" THEN
      RAISE EXCEPTION 'financial period identity is frozen after calculation';
    END IF;
  END IF;

  IF NEW.status IN ('calculated'::"FinancialPeriodStatus", 'posted'::"FinancialPeriodStatus") THEN
    SELECT COALESCE(SUM("amountCents"), 0), COALESCE(SUM("shareBps"), 0), COUNT(*)
      INTO total_amount, total_bps, allocation_count
    FROM "financial_distribution_allocations"
    WHERE "financialPeriodId" = NEW.id;

    IF NEW."remainingPoolCents" IS NULL OR total_amount <> NEW."remainingPoolCents" THEN
      RAISE EXCEPTION 'allocation amounts must equal the remaining pool';
    END IF;

    IF NEW."distributionMethod" = 'custom'::"DistributionMethod"
       AND (NEW."remainingPoolCents" > 0 OR allocation_count > 0)
       AND total_bps <> 10000 THEN
      RAISE EXCEPTION 'custom distribution shares must sum to 10000 basis points';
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
    FROM "financial_distribution_allocations" allocation
    JOIN "ledger_entries" credit
      ON credit."distributionAllocationId" = allocation.id
     AND credit."entryType" = 'profit_distribution'::"LedgerEntryType"
    WHERE allocation."financialPeriodId" = NEW.id
      AND NOT EXISTS (
        SELECT 1
        FROM "ledger_entries" reversal
        WHERE reversal."reversesEntryId" = credit.id
      )
  ) THEN
    RAISE EXCEPTION 'voided financial period must reverse every profit distribution';
  END IF;

  RETURN NULL;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_allocations_frozen() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  period_status "FinancialPeriodStatus";
  period_id text;
BEGIN
  period_id := CASE
    WHEN TG_OP = 'DELETE' THEN OLD."financialPeriodId"
    ELSE NEW."financialPeriodId"
  END;

  SELECT status INTO period_status
  FROM "financial_periods"
  WHERE id = period_id;

  IF period_status IN (
    'calculated'::"FinancialPeriodStatus",
    'posted'::"FinancialPeriodStatus",
    'voided'::"FinancialPeriodStatus"
  ) THEN
    RAISE EXCEPTION 'distribution allocations are frozen while the financial period is %', period_status;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_proxy_payments_shape() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  assignment_proxy text;
  assignment_member text;
  report_assignment text;
BEGIN
  SELECT "proxyWorkerId", "memberProfileId"
    INTO assignment_proxy, assignment_member
  FROM "shift_assignments"
  WHERE id = NEW."shiftAssignmentId";

  IF assignment_proxy IS DISTINCT FROM NEW."proxyWorkerId" OR assignment_member IS NOT NULL THEN
    RAISE EXCEPTION 'proxy payment assignment must belong to that proxy worker';
  END IF;

  SELECT "shiftAssignmentId" INTO report_assignment
  FROM "work_reports"
  WHERE id = NEW."workReportId";

  IF report_assignment IS DISTINCT FROM NEW."shiftAssignmentId" THEN
    RAISE EXCEPTION 'proxy payment report must belong to the assignment';
  END IF;

  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_expenses_shape() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  fund_glovo_account text;
  shift_glovo_account text;
BEGIN
  IF NEW."fundAccountId" IS NOT NULL THEN
    SELECT "glovoAccountId" INTO fund_glovo_account
    FROM "fund_accounts"
    WHERE id = NEW."fundAccountId";

    IF fund_glovo_account IS DISTINCT FROM NEW."glovoAccountId" THEN
      RAISE EXCEPTION 'expense fund must belong to the same Glovo account';
    END IF;
  END IF;

  IF NEW."proxyPaymentId" IS NOT NULL THEN
    SELECT assignment."glovoAccountId" INTO shift_glovo_account
    FROM "proxy_payments" payment
    JOIN "shift_assignments" assignment ON assignment.id = payment."shiftAssignmentId"
    WHERE payment.id = NEW."proxyPaymentId";

    IF shift_glovo_account IS DISTINCT FROM NEW."glovoAccountId" THEN
      RAISE EXCEPTION 'proxy expense account must match the shift Glovo account';
    END IF;
  END IF;

  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION rider_audit_logs_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  payload text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'audit_logs is append-only';
  END IF;

  payload := concat(NEW.before::text, ' ', NEW.after::text);
  IF payload ILIKE '%credentialCiphertext%'
     OR payload ILIKE '%credential_ciphertext%'
     OR payload ~* '"password"\s*:' THEN
    RAISE EXCEPTION 'audit log cannot store credential material';
  END IF;

  RETURN NEW;
END;
$fn$;

CREATE TRIGGER "shift_assignments_copy_shift"
BEFORE INSERT OR UPDATE ON "shift_assignments"
FOR EACH ROW EXECUTE FUNCTION rider_shift_assignments_copy();

CREATE TRIGGER "shifts_guard_move"
BEFORE UPDATE ON "shifts"
FOR EACH ROW EXECUTE FUNCTION rider_shifts_guard();

CREATE TRIGGER "shifts_refresh_assignments"
AFTER UPDATE ON "shifts"
FOR EACH ROW EXECUTE FUNCTION rider_shifts_refresh_assignments();

CREATE TRIGGER "work_reports_rule_account"
BEFORE INSERT OR UPDATE ON "work_reports"
FOR EACH ROW EXECUTE FUNCTION rider_work_reports_before_insert();

CREATE TRIGGER "work_reports_revision_insert"
AFTER INSERT ON "work_reports"
FOR EACH ROW EXECUTE FUNCTION rider_work_reports_after_insert();

CREATE TRIGGER "work_reports_revision_update"
BEFORE UPDATE ON "work_reports"
FOR EACH ROW EXECUTE FUNCTION rider_work_reports_before_update();

CREATE TRIGGER "work_report_revisions_append_only"
BEFORE UPDATE OR DELETE ON "work_report_revisions"
FOR EACH ROW EXECUTE FUNCTION rider_reject_mutation();

CREATE TRIGGER "financial_rules_append_only"
BEFORE UPDATE OR DELETE ON "financial_rules"
FOR EACH ROW EXECUTE FUNCTION rider_reject_mutation();

CREATE TRIGGER "proxy_worker_rates_append_only"
BEFORE UPDATE OR DELETE ON "proxy_worker_rates"
FOR EACH ROW EXECUTE FUNCTION rider_reject_mutation();

CREATE TRIGGER "proxy_payment_events_append_only"
BEFORE UPDATE OR DELETE ON "proxy_payment_events"
FOR EACH ROW EXECUTE FUNCTION rider_reject_mutation();

CREATE TRIGGER "ledger_entries_shape"
BEFORE INSERT ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION rider_ledger_entries_shape();

CREATE TRIGGER "ledger_entries_apply_cache"
AFTER INSERT ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION rider_ledger_entries_apply_cache();

CREATE TRIGGER "ledger_entries_append_only"
BEFORE UPDATE OR DELETE ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION rider_reject_mutation();

CREATE TRIGGER "wallets_balance_guard"
BEFORE UPDATE ON "wallets"
FOR EACH ROW EXECUTE FUNCTION rider_balance_cache_guard();

CREATE TRIGGER "fund_accounts_balance_guard"
BEFORE UPDATE ON "fund_accounts"
FOR EACH ROW EXECUTE FUNCTION rider_balance_cache_guard();

CREATE TRIGGER "financial_periods_guard"
BEFORE INSERT OR UPDATE OR DELETE ON "financial_periods"
FOR EACH ROW EXECUTE FUNCTION rider_financial_periods_guard();

CREATE CONSTRAINT TRIGGER "financial_periods_void_reversed"
AFTER UPDATE ON "financial_periods"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION rider_financial_periods_void_reversed();

CREATE TRIGGER "distribution_allocations_frozen"
BEFORE INSERT OR UPDATE OR DELETE ON "financial_distribution_allocations"
FOR EACH ROW EXECUTE FUNCTION rider_allocations_frozen();

CREATE TRIGGER "proxy_payments_shape"
BEFORE INSERT OR UPDATE ON "proxy_payments"
FOR EACH ROW EXECUTE FUNCTION rider_proxy_payments_shape();

CREATE TRIGGER "expenses_shape"
BEFORE INSERT OR UPDATE ON "expenses"
FOR EACH ROW EXECUTE FUNCTION rider_expenses_shape();

CREATE TRIGGER "audit_logs_guard"
BEFORE INSERT OR UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION rider_audit_logs_guard();

COMMIT;
