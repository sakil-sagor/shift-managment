export type BasisPoints = {
  rentalShareBps: number;
  reserveShareBps: number;
  maintenanceShareBps: number;
  remainingShareBps: number;
};

export type AllocationCents = {
  rentalCents: number;
  reserveCents: number;
  maintenanceCents: number;
  remainingCents: number;
};

export type WeightedPart = {
  id: string;
  weight: bigint;
};

const BASIS_POINT_TOTAL = 10000;

export function assertBasisPoints(rule: BasisPoints): void {
  const values = [
    rule.rentalShareBps,
    rule.reserveShareBps,
    rule.maintenanceShareBps,
    rule.remainingShareBps,
  ];

  if (values.some((value) => !Number.isInteger(value) || value < 0 || value > BASIS_POINT_TOTAL)) {
    throw new Error("Each share must be an integer from 0 to 10000 basis points.");
  }

  const total = values.reduce((sum, value) => sum + value, 0);

  if (total !== BASIS_POINT_TOTAL) {
    throw new Error("Rental, reserve, maintenance, and remaining shares must sum to 10000 basis points.");
  }
}

export function allocateReportCents(grossCents: number, rule: BasisPoints): AllocationCents {
  if (!Number.isInteger(grossCents) || grossCents < 0) {
    throw new Error("Gross earnings must be a non-negative integer number of cents.");
  }

  assertBasisPoints(rule);
  const gross = BigInt(grossCents);
  const rentalCents = (gross * BigInt(rule.rentalShareBps)) / BigInt(BASIS_POINT_TOTAL);
  const reserveCents = (gross * BigInt(rule.reserveShareBps)) / BigInt(BASIS_POINT_TOTAL);
  const maintenanceCents = (gross * BigInt(rule.maintenanceShareBps)) / BigInt(BASIS_POINT_TOTAL);
  const remainingCents = gross - rentalCents - reserveCents - maintenanceCents;

  return {
    rentalCents: toSafeNumber(rentalCents),
    reserveCents: toSafeNumber(reserveCents),
    maintenanceCents: toSafeNumber(maintenanceCents),
    remainingCents: toSafeNumber(remainingCents),
  };
}

export function allocateLargestRemainder(total: bigint, parts: WeightedPart[]): Map<string, bigint> {
  if (total < 0n) {
    throw new Error("Amount cannot be negative.");
  }

  const ids = new Set<string>();

  for (const part of parts) {
    if (ids.has(part.id)) {
      throw new Error("Distribution ids must be unique.");
    }

    ids.add(part.id);

    if (part.weight < 0n) {
      throw new Error("Distribution weight cannot be negative.");
    }
  }

  const weightSum = parts.reduce((sum, part) => sum + part.weight, 0n);

  if (parts.length === 0) {
    if (total !== 0n) {
      throw new Error("There is nobody to receive this amount.");
    }

    return new Map();
  }

  if (weightSum === 0n) {
    if (total !== 0n) {
      throw new Error("Distribution weights must be greater than zero.");
    }

    return new Map(parts.map((part) => [part.id, 0n]));
  }

  const base = parts.map((part) => {
    const product = total * part.weight;
    return {
      id: part.id,
      amount: product / weightSum,
      remainder: product % weightSum,
    };
  });
  let leftover = total - base.reduce((sum, row) => sum + row.amount, 0n);
  const ranked = [...base].sort((left, right) => {
    if (left.remainder === right.remainder) {
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    }

    return left.remainder > right.remainder ? -1 : 1;
  });
  const result = new Map(base.map((row) => [row.id, row.amount]));

  for (const row of ranked) {
    if (leftover === 0n) {
      break;
    }

    result.set(row.id, (result.get(row.id) ?? 0n) + 1n);
    leftover -= 1n;
  }

  return result;
}

export function basisPointsFromAmounts(amounts: Map<string, bigint>): Map<string, bigint> {
  const total = [...amounts.values()].reduce((sum, amount) => sum + amount, 0n);
  const parts = [...amounts.entries()].map(([id, weight]) => ({ id, weight }));

  if (total === 0n) {
    return allocateLargestRemainder(BigInt(BASIS_POINT_TOTAL), parts.map((part) => ({ ...part, weight: 1n })));
  }

  return allocateLargestRemainder(BigInt(BASIS_POINT_TOTAL), parts);
}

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
