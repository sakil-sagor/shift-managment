-- Per-assignment hourly rate for proxy staffing.
ALTER TABLE "shift_assignments" ADD COLUMN "hourlyRateCents" INTEGER;

ALTER TABLE "shift_assignments"
  ADD CONSTRAINT "shift_assignments_hourly_rate_chk"
  CHECK (
    "hourlyRateCents" IS NULL
    OR "hourlyRateCents" > 0
  );
