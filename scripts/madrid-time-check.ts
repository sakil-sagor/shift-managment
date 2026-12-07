import {
  MadridTimeError,
  assertInstantInsideWeek,
  madridLocalToUtc,
  resolveShiftRange,
} from "../lib/madrid-time";

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

function expectInvalid(label: string, run: () => void): void {
  try {
    run();
  } catch (error) {
    if (error instanceof MadridTimeError && error.code === "invalid") {
      return;
    }

    throw new Error(`${label} threw an unexpected error: ${String(error)}`);
  }

  throw new Error(`${label} was accepted`);
}

const weekStart = "2026-12-07";

const sameEvening = resolveShiftRange({
  weekStart,
  date: "2026-12-10",
  startTime: "23:00",
  endTime: "23:59",
});
assert(sameEvening.date === "2026-12-10", "23:00–23:59 date");
assert(sameEvening.endDate === "2026-12-10", "23:00–23:59 end date");
assert(sameEvening.endsAt > sameEvening.startsAt, "23:00–23:59 order");

expectInvalid("23:00–00:00", () => {
  resolveShiftRange({
    weekStart,
    date: "2026-12-13",
    startTime: "23:00",
    endTime: "00:00",
  });
});

expectInvalid("18:00–02:00", () => {
  resolveShiftRange({
    weekStart,
    date: "2026-12-10",
    startTime: "18:00",
    endTime: "02:00",
  });
});

expectInvalid("equal times", () => {
  resolveShiftRange({
    weekStart,
    date: "2026-12-10",
    startTime: "10:00",
    endTime: "10:00",
  });
});

try {
  madridLocalToUtc("2026-03-29", "02:30");
  throw new Error("spring DST gap was accepted");
} catch (error) {
  if (!(error instanceof MadridTimeError) || error.code !== "gap") {
    throw error;
  }
}

const fallFold = madridLocalToUtc("2026-10-25", "02:30");
assert(
  fallFold.toISOString() === "2026-10-25T00:30:00.000Z",
  `fall DST fold stored ${fallFold.toISOString()}`,
);

const storedStart = madridLocalToUtc("2026-12-10", "18:00");
const storedEnd = madridLocalToUtc("2026-12-11", "02:00");

try {
  assertInstantInsideWeek(weekStart, storedStart, storedEnd);
  throw new Error("stored cross-date shift was accepted");
} catch (error) {
  if (!(error instanceof MadridTimeError) || error.code !== "outside-week") {
    throw error;
  }
}

assertInstantInsideWeek(
  weekStart,
  sameEvening.startsAt,
  sameEvening.endsAt,
);

console.log("madrid-time-check passed");
