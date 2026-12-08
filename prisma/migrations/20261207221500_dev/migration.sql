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
CREATE TYPE "FundKind" AS ENUM ('rental', 'reserve', 'maintenance', 'remaining');

-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('rental_allocation', 'reserve_allocation', 'maintenance_allocation', 'remaining_allocation', 'remaining_distribution_debit', 'profit_distribution', 'settlement_debit', 'settlement_reversal', 'expense_debit', 'expense_reversal', 'rental_allocation_reversal', 'reserve_allocation_reversal', 'maintenance_allocation_reversal', 'remaining_allocation_reversal', 'remaining_distribution_reversal', 'profit_distribution_reversal');

-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('pending', 'posted', 'voided');

-- CreateEnum
CREATE TYPE "SettlementMethod" AS ENUM ('cash', 'bank', 'transfer', 'other');

-- CreateEnum
CREATE TYPE "ProxyPaymentStatus" AS ENUM ('pending', 'paid', 'voided');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL,
    "image" TEXT,
    "role" TEXT,
    "banned" BOOLEAN,
    "banReason" TEXT,
    "banExpires" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "impersonatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verifications" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3),

    CONSTRAINT "verifications_pkey" PRIMARY KEY ("id")
);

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
    "financialRuleId" TEXT,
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
    "reviewNote" TEXT,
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
    "reviewNote" TEXT,
    "financialRuleId" TEXT,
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
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_key" ON "sessions"("token");

-- CreateIndex
CREATE INDEX "sessions_userId_token_idx" ON "sessions"("userId", "token");

-- CreateIndex
CREATE INDEX "accounts_userId_idx" ON "accounts"("userId");

-- CreateIndex
CREATE INDEX "verifications_identifier_idx" ON "verifications"("identifier");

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
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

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
