import type {
  AssignmentStatusName,
  MemberAssignment,
} from "@/schema/assignmentSchema";

export type AssignmentDisplayStatus = "requested" | "approved";

const VISIBLE_ASSIGNMENT_STATUSES: ReadonlySet<AssignmentStatusName> = new Set([
  "requested",
  "approved",
]);

export function isVisibleMemberAssignment(
  assignment: MemberAssignment,
): boolean {
  return VISIBLE_ASSIGNMENT_STATUSES.has(assignment.status);
}

export function getAssignmentDisplayStatus(
  assignment: MemberAssignment,
): AssignmentDisplayStatus {
  if (assignment.status === "approved") {
    return "approved";
  }

  return "requested";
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
