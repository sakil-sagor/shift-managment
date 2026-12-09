-- Drop Glovo fund ledger stack
DROP TABLE IF EXISTS "ledger_entries";
DROP TABLE IF EXISTS "fund_accounts";
DROP TYPE IF EXISTS "LedgerEntryType";
DROP TYPE IF EXISTS "FundKind";

-- Member fund contributions
CREATE TABLE "member_fund_entries" (
    "id" TEXT NOT NULL,
    "memberProfileId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_fund_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "member_fund_entries_month_idx" ON "member_fund_entries"("month");
CREATE INDEX "member_fund_entries_memberProfileId_month_idx" ON "member_fund_entries"("memberProfileId", "month");

ALTER TABLE "member_fund_entries" ADD CONSTRAINT "member_fund_entries_memberProfileId_fkey" FOREIGN KEY ("memberProfileId") REFERENCES "member_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
