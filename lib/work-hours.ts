/**
 * Counted working hours from a scheduled duration, with full-hour / half-hour
 * tolerance. Used by member report persistence and read-only UI display.
 *
 * Rules (remainder = durationMinutes % 60):
 * - remainder <= 5 or >= 55 → nearest full hour
 * - 25..35 inclusive → half hour (.5)
 * - otherwise → floor to previous full hour
 */
export function countedHoursFromDurationMinutes(
  durationMinutes: number,
): number {
  const total = Math.floor(durationMinutes);

  if (!Number.isFinite(total) || total <= 0) {
    return 0;
  }

  const remainder = total % 60;
  const baseHours = Math.floor(total / 60);

  if (remainder <= 5) {
    return baseHours;
  }

  if (remainder >= 55) {
    return baseHours + 1;
  }

  if (remainder >= 25 && remainder <= 35) {
    return baseHours + 0.5;
  }

  return baseHours;
}

export function minutesWorkedFromDurationMinutes(
  durationMinutes: number,
): number {
  return countedHoursFromDurationMinutes(durationMinutes) * 60;
}

export function durationMinutesBetween(startsAt: Date, endsAt: Date): number {
  return Math.floor((endsAt.getTime() - startsAt.getTime()) / 60_000);
}

export function countedHoursFromRange(startsAt: Date, endsAt: Date): number {
  return countedHoursFromDurationMinutes(
    durationMinutesBetween(startsAt, endsAt),
  );
}

export function minutesWorkedFromRange(startsAt: Date, endsAt: Date): number {
  return minutesWorkedFromDurationMinutes(
    durationMinutesBetween(startsAt, endsAt),
  );
}

export function formatCountedHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) {
    return "0";
  }

  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
}
