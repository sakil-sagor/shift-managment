/**
 * Europe/Madrid wall-clock conversion.
 *
 * Offsets come from `Intl` at the instant being converted. A fixed UTC offset
 * is never applied.
 *
 * A local time that does not exist on the spring-forward day is rejected.
 * A local time that occurs twice on the fall-back day uses the earlier
 * instant: the offset still in effect before the clock goes back.
 */

export const MADRID_TIME_ZONE = "Europe/Madrid";

export class MadridTimeError extends Error {
  readonly code: "invalid" | "gap" | "outside-week";

  constructor(code: "invalid" | "gap" | "outside-week", message: string) {
    super(message);
    this.name = "MadridTimeError";
    this.code = code;
  }
}

type CalendarDate = {
  year: number;
  month: number;
  day: number;
};

type ClockTime = {
  hour: number;
  minute: number;
};

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function isValidDateOnly(value: string): boolean {
  return parseDateOnly(value) !== null;
}

export function parseDateOnly(value: string): CalendarDate | null {
  const match = DATE_PATTERN.exec(value);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));

  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

export function dateOnlyToUtcDate(value: string): Date {
  const calendar = parseDateOnly(value);

  if (!calendar) {
    throw new MadridTimeError("invalid", "Enter a valid date.");
  }

  return new Date(Date.UTC(calendar.year, calendar.month - 1, calendar.day));
}

export function formatUtcDateOnly(value: Date): string {
  return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
}

export function isMondayDate(value: string): boolean {
  const calendar = parseDateOnly(value);

  if (!calendar) {
    return false;
  }

  return (
    new Date(Date.UTC(calendar.year, calendar.month - 1, calendar.day)).getUTCDay() ===
    1
  );
}

export function addCalendarDays(value: string, days: number): string {
  const calendar = parseDateOnly(value);

  if (!calendar) {
    throw new MadridTimeError("invalid", "Enter a valid date.");
  }

  const utc = new Date(Date.UTC(calendar.year, calendar.month - 1, calendar.day));
  utc.setUTCDate(utc.getUTCDate() + days);
  return formatUtcDateOnly(utc);
}

export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addCalendarDays(weekStart, index));
}

export function madridToday(now: Date = new Date()): string {
  return formatMadrid(now).date;
}

export function madridWeekRange(day: string): { from: string; to: string } {
  const calendar = parseDateOnly(day);

  if (!calendar) {
    throw new MadridTimeError("invalid", "Enter a valid date.");
  }

  const weekday = new Date(Date.UTC(calendar.year, calendar.month - 1, calendar.day)).getUTCDay();
  const daysSinceMonday = weekday === 0 ? 6 : weekday - 1;
  const from = addCalendarDays(day, -daysSinceMonday);

  return { from, to: addCalendarDays(from, 6) };
}

export function madridMonthRange(day: string): { from: string; to: string } {
  const calendar = parseDateOnly(day);

  if (!calendar) {
    throw new MadridTimeError("invalid", "Enter a valid date.");
  }

  const from = `${calendar.year}-${pad(calendar.month)}-01`;
  const lastDay = new Date(Date.UTC(calendar.year, calendar.month, 0)).getUTCDate();

  return { from, to: `${calendar.year}-${pad(calendar.month)}-${pad(lastDay)}` };
}

export function formatCalendarDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dateOnlyToUtcDate(value));
}

export function formatWeekdayDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(dateOnlyToUtcDate(value));
}

function parseTime(value: string): ClockTime | null {
  const match = TIME_PATTERN.exec(value);

  if (!match) {
    return null;
  }

  return {
    hour: Number(match[1]),
    minute: Number(match[2]),
  };
}

export function normalizeTime(value: string): string | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value.trim());

  if (!match) {
    return null;
  }

  return `${match[1]}:${match[2]}`;
}

type WallParts = CalendarDate & ClockTime & { second: number };

function readWallClock(instant: Date): WallParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MADRID_TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);

  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((item) => item.type === type);

    if (!part) {
      throw new MadridTimeError("invalid", "Enter a valid date and time.");
    }

    return Number(part.value);
  };

  let hour = read("hour");

  if (hour === 24) {
    hour = 0;
  }

  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour,
    minute: read("minute"),
    second: read("second"),
  };
}

function offsetMinutes(instant: Date): number {
  const wall = readWallClock(instant);
  const wallAsUtc = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
  );

  return Math.round((wallAsUtc - instant.getTime()) / 60_000);
}

function sameWallClock(
  instant: Date,
  calendar: CalendarDate,
  clock: ClockTime,
): boolean {
  const wall = readWallClock(instant);

  return (
    wall.year === calendar.year &&
    wall.month === calendar.month &&
    wall.day === calendar.day &&
    wall.hour === clock.hour &&
    wall.minute === clock.minute
  );
}

export function madridLocalToUtc(date: string, time: string): Date {
  const calendar = parseDateOnly(date);
  const clock = parseTime(time);

  if (!calendar || !clock) {
    throw new MadridTimeError("invalid", "Enter a valid date and time.");
  }

  const desired = Date.UTC(
    calendar.year,
    calendar.month - 1,
    calendar.day,
    clock.hour,
    clock.minute,
    0,
    0,
  );
  const firstOffset = offsetMinutes(new Date(desired));
  let utcMillis = desired - firstOffset * 60_000;
  const secondOffset = offsetMinutes(new Date(utcMillis));

  if (secondOffset !== firstOffset) {
    utcMillis = desired - secondOffset * 60_000;
  }

  if (!sameWallClock(new Date(utcMillis), calendar, clock)) {
    throw new MadridTimeError(
      "gap",
      "That time does not exist in Europe/Madrid because the clocks spring forward.",
    );
  }

  const earlierMillis = utcMillis - 60 * 60_000;

  if (sameWallClock(new Date(earlierMillis), calendar, clock)) {
    return new Date(earlierMillis);
  }

  return new Date(utcMillis);
}

export function formatMadrid(instant: Date): { date: string; time: string } {
  const wall = readWallClock(instant);

  return {
    date: `${wall.year}-${pad(wall.month)}-${pad(wall.day)}`,
    time: `${pad(wall.hour)}:${pad(wall.minute)}`,
  };
}

export function weekBounds(weekStart: string): { start: Date; end: Date } {
  if (!isMondayDate(weekStart)) {
    throw new MadridTimeError("invalid", "Week start must be a Monday.");
  }

  return {
    start: madridLocalToUtc(weekStart, "00:00"),
    end: madridLocalToUtc(addCalendarDays(weekStart, 7), "00:00"),
  };
}

export type ResolvedShiftRange = {
  startsAt: Date;
  endsAt: Date;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
};

export function resolveShiftRange(input: {
  weekStart: string;
  date: string;
  startTime: string;
  endTime: string;
}): ResolvedShiftRange {
  if (!isMondayDate(input.weekStart)) {
    throw new MadridTimeError("invalid", "Week start must be a Monday.");
  }

  if (!isValidDateOnly(input.date) || !weekDates(input.weekStart).includes(input.date)) {
    throw new MadridTimeError(
      "outside-week",
      "Shift date must be inside this schedule week.",
    );
  }

  const startTime = normalizeTime(input.startTime);
  const endTime = normalizeTime(input.endTime);

  if (!startTime || !endTime) {
    throw new MadridTimeError("invalid", "Enter a valid start and end time.");
  }

  if (endTime <= startTime) {
    throw new MadridTimeError(
      "invalid",
      "End time must be after start time on the same Europe/Madrid date. 00:00 belongs to the next day.",
    );
  }

  const startsAt = madridLocalToUtc(input.date, startTime);
  const endDate = input.date;
  const endsAt = madridLocalToUtc(endDate, endTime);
  const bounds = weekBounds(input.weekStart);
  const startMadrid = formatMadrid(startsAt);
  const endMadrid = formatMadrid(endsAt);

  if (
    startMadrid.date !== input.date ||
    endMadrid.date !== input.date ||
    endsAt <= startsAt
  ) {
    throw new MadridTimeError(
      "invalid",
      "Start and end must fall on the same Europe/Madrid date.",
    );
  }

  if (startsAt < bounds.start || endsAt > bounds.end) {
    throw new MadridTimeError(
      "outside-week",
      "The shift must end before the next Monday at 00:00 Europe/Madrid.",
    );
  }

  return {
    startsAt,
    endsAt,
    date: input.date,
    endDate,
    startTime,
    endTime,
  };
}

export function assertInstantInsideWeek(
  weekStart: string,
  startsAt: Date,
  endsAt: Date,
): void {
  const bounds = weekBounds(weekStart);
  const start = formatMadrid(startsAt);
  const end = formatMadrid(endsAt);

  if (
    startsAt < bounds.start ||
    endsAt > bounds.end ||
    endsAt <= startsAt ||
    start.date !== end.date ||
    !weekDates(weekStart).includes(start.date)
  ) {
    throw new MadridTimeError(
      "outside-week",
      "The shift must start and end on the same date inside this schedule week.",
    );
  }
}
