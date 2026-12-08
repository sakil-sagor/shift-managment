import type {
  AssignmentStatusName,
  MemberAssignment,
} from "@/schema/assignmentSchema";

export type AssignmentDisplayStatus = AssignmentStatusName | "completed";

export function isAssignmentCompleted(assignment: MemberAssignment): boolean {
  if (assignment.status !== "approved") {
    return false;
  }

  const endsAt = Date.parse(assignment.endsAt);
  return Number.isFinite(endsAt) && endsAt <= Date.now();
}

export function getAssignmentDisplayStatus(
  assignment: MemberAssignment,
): AssignmentDisplayStatus {
  if (isAssignmentCompleted(assignment)) {
    return "completed";
  }

  return assignment.status;
}

export function formatShiftTimeRange(
  startTime: string,
  endTime: string,
  date: string,
  endDate: string,
): string {
  const nextDay = endDate !== date ? " (next day)" : "";
  return `${startTime}–${endTime}${nextDay}`;
}
