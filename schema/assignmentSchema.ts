import { isMondayDate, isValidDateOnly } from "@/lib/madrid-time";
import { InferType, number, object, string } from "yup";

const optionalQueryString = string().transform((value: unknown) => {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
});

const optionalId = string()
  .transform((value: unknown) => {
    if (typeof value !== "string") {
      return undefined;
    }

    const trimmed = value.trim();
    return trimmed.length === 0 ? undefined : trimmed;
  })
  .optional();

export const decisionNoteSchema = string()
  .transform((value: unknown) => {
    if (value === undefined || value === null) {
      return null;
    }

    if (typeof value !== "string") {
      return value;
    }

    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .nullable()
  .max(500, "Decision note is too long")
  .optional();

const paginationFields = {
  page: number().integer().min(1).default(1),
  limit: number().integer().min(1).max(100).default(10),
};

export const assignmentListQuerySchema = object({
  ...paginationFields,
  scheduleWeekId: optionalQueryString.optional(),
  shiftId: optionalQueryString.optional(),
  memberProfileId: optionalQueryString.optional(),
  proxyWorkerId: optionalQueryString.optional(),
  status: optionalQueryString
    .oneOf(
      ["requested", "approved", "rejected", "cancelled"],
      "Status must be requested, approved, rejected, or cancelled",
    )
    .optional(),
});

export const assignmentSummaryParamsSchema = object({
  id: string().trim().min(1, "Schedule id is required").required(),
});

export const assignmentIdSchema = object({
  id: string().trim().min(1, "Assignment id is required").required(),
});

export const shiftIdParamSchema = object({
  shiftId: string().trim().min(1, "Shift id is required").required(),
});

export const decisionBodySchema = object({
  decisionNote: decisionNoteSchema,
});

const optionalHourlyRateCents = number()
  .transform((value: unknown, original: unknown) => {
    if (original === undefined || original === null || original === "") {
      return undefined;
    }
    return value;
  })
  .integer("Hourly rate must be whole cents")
  .positive("Hourly rate must be greater than zero")
  .optional();

export const assignBodySchema = object({
  memberProfileId: optionalId,
  proxyWorkerId: optionalId,
  hourlyRateCents: optionalHourlyRateCents,
  decisionNote: decisionNoteSchema,
})
  .test("one-assignee", "Choose a member or a proxy worker", (value) => {
    if (!value) {
      return false;
    }

    const hasMember =
      typeof value.memberProfileId === "string" && value.memberProfileId.length > 0;
    const hasProxy =
      typeof value.proxyWorkerId === "string" && value.proxyWorkerId.length > 0;
    return hasMember !== hasProxy;
  })
  .test("proxy-rate", "Hourly rate is required for a proxy worker", (value) => {
    if (!value) {
      return false;
    }

    const hasProxy =
      typeof value.proxyWorkerId === "string" && value.proxyWorkerId.length > 0;
    if (!hasProxy) {
      return value.hourlyRateCents === undefined;
    }

    return typeof value.hourlyRateCents === "number" && value.hourlyRateCents > 0;
  });

export const setProxyRateSchema = object({
  hourlyRateCents: number()
    .integer("Hourly rate must be whole cents")
    .positive("Hourly rate must be greater than zero")
    .required("Hourly rate is required"),
});

export const memberWeekListQuerySchema = object({
  ...paginationFields,
  search: optionalQueryString
    .test("week-start", "Week start must be YYYY-MM-DD", (value) => {
      if (value === undefined) {
        return true;
      }

      return /^\d{4}-\d{2}-\d{2}$/.test(value) && isValidDateOnly(value);
    })
    .test("monday", "Week start must be a Monday", (value) => {
      if (value === undefined) {
        return true;
      }

      return isMondayDate(value);
    })
    .optional(),
  status: optionalQueryString
    .oneOf(["published", "closed"], "Status must be published or closed")
    .optional(),
});

export const memberAssignmentListQuerySchema = object({
  ...paginationFields,
  status: optionalQueryString
    .oneOf(
      ["requested", "approved", "rejected", "cancelled"],
      "Status must be requested, approved, rejected, or cancelled",
    )
    .optional(),
});

export const weekIdSchema = object({
  id: string().trim().min(1, "Schedule id is required").required(),
});

export type AssignmentListQuery = InferType<typeof assignmentListQuerySchema>;
export type DecisionBody = InferType<typeof decisionBodySchema>;
export type AssignBody = InferType<typeof assignBodySchema>;
export type SetProxyRateInput = InferType<typeof setProxyRateSchema>;
export type MemberWeekListQuery = InferType<typeof memberWeekListQuerySchema>;
export type MemberAssignmentListQuery = InferType<
  typeof memberAssignmentListQuerySchema
>;

export type AssignmentStatusName =
  | "requested"
  | "approved"
  | "rejected"
  | "cancelled";

export type AssigneeKind = "member" | "proxy";
export type ActiveStatus = "active" | "inactive";
export type ShiftAvailability =
  | "available"
  | "requested"
  | "approved"
  | "filled"
  | "blocked"
  | "unavailable";

export type AdminAssignment = {
  id: string;
  shiftId: string;
  scheduleWeekId: string;
  status: AssignmentStatusName;
  assigneeKind: AssigneeKind;
  assigneeKey: string;
  memberProfileId: string | null;
  memberName: string | null;
  memberEmail: string | null;
  memberStatus: ActiveStatus | null;
  proxyWorkerId: string | null;
  proxyDisplayName: string | null;
  proxyStatus: ActiveStatus | null;
  hourlyRateCents: number | null;
  glovoAccountLabel: string;
  startsAt: string;
  endsAt: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  requestedAt: string;
  reviewedAt: string | null;
  decisionNote: string | null;
};

export type ApprovedAssignee = {
  assignmentId: string;
  assigneeKind: AssigneeKind;
  memberProfileId: string | null;
  memberName: string | null;
  memberEmail: string | null;
  memberStatus: ActiveStatus | null;
  proxyWorkerId: string | null;
  proxyDisplayName: string | null;
  proxyStatus: ActiveStatus | null;
  hourlyRateCents: number | null;
};

export type AssignmentSummaryShift = {
  id: string;
  glovoAccountLabel: string;
  startsAt: string;
  endsAt: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  approved: ApprovedAssignee | null;
  requestedCount: number;
};

export type MemberWeekSummary = {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: "published" | "closed";
  scheduledShiftCount: number;
};

export type MemberShift = {
  id: string;
  glovoAccountLabel: string;
  startsAt: string;
  endsAt: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  availability: ShiftAvailability;
  myAssignmentId: string | null;
};

export type MemberWeekDetail = MemberWeekSummary & {
  profileStatus: ActiveStatus;
  shifts: MemberShift[];
};

export type MemberAssignmentReportStatus =
  | "draft"
  | "submitted"
  | "accepted"
  | "rejected";

export type MemberAssignment = {
  id: string;
  shiftId: string;
  scheduleWeekId: string;
  weekStart: string;
  weekStatus: "draft" | "published" | "closed";
  status: AssignmentStatusName;
  glovoAccountLabel: string;
  startsAt: string;
  endsAt: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  requestedAt: string;
  reviewedAt: string | null;
  decisionNote: string | null;
  reportId: string | null;
  reportStatus: MemberAssignmentReportStatus | null;
};

export type GlovoPassReveal = {
  loginUsername: string;
  password: string;
};
