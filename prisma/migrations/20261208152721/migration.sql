/*
  Warnings:

  - A unique constraint covering the columns `[shiftId,assigneeKey]` on the table `shift_assignments` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "shift_assignments_one_open";

-- CreateIndex
CREATE UNIQUE INDEX "shift_assignments_one_open" ON "shift_assignments"("shiftId", "assigneeKey") WHERE (status IN ('requested', 'approved'));
