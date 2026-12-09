/*
  Warnings:

  - A unique constraint covering the columns `[shiftId,assigneeKey]` on the table `shift_assignments` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "shift_assignments_one_open";

-- AlterTable
ALTER TABLE "member_fund_entries" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(3),
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(3);

-- CreateIndex
CREATE UNIQUE INDEX "shift_assignments_one_open" ON "shift_assignments"("shiftId", "assigneeKey") WHERE (status IN ('requested', 'approved'));
