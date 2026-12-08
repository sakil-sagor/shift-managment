export function proxyPayCents(hourlyRateCents: number, minutesWorked: number): number {
  if (!Number.isInteger(hourlyRateCents) || hourlyRateCents < 0) {
    throw new Error("Hourly rate must be a non-negative integer number of cents.");
  }

  if (!Number.isInteger(minutesWorked) || minutesWorked < 0) {
    throw new Error("Minutes worked must be a non-negative integer.");
  }

  return toSafeNumber((BigInt(hourlyRateCents) * BigInt(minutesWorked)) / 60n);
}

function toSafeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Amount is too large.");
  }

  return Number(value);
}
