import { isValidDateOnly, normalizeTime } from "@/lib/madrid-time";
import { InferType, number, object, string } from "yup";

const timeSchema = string()
  .trim()
  .transform((value: unknown) => {
    if (typeof value !== "string") {
      return value;
    }

    return normalizeTime(value) ?? value.trim();
  })
  .matches(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be HH:mm");

const optionalQueryString = string().transform((value: unknown) => {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
});

const dateQuery = optionalQueryString
  .test("real-date", "Enter a valid date", (value) => {
    return value === undefined || isValidDateOnly(value);
  })
  .optional();

const optionalCents = number()
  .integer("Amount must be whole cents")
  .min(0, "Amount cannot be negative")
  .nullable()
  .notRequired();

const notesSchema = string()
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
  .max(2000, "Notes are too long")
  .optional();

const measureFields = {
  startTime: timeSchema.required("Start time is required"),
  endTime: timeSchema.required("End time is required"),
  minutesWorked: number()
    .integer("Minutes worked must be a whole number")
    .min(1, "Minutes worked must be greater than zero")
    .required("Minutes worked is required"),
  completedOrders: number()
    .integer("Completed orders must be a whole number")
    .min(0, "Completed orders cannot be negative")
    .required("Completed orders are required"),
  cancelledOrders: number()
    .integer("Cancelled orders must be a whole number")
    .min(0, "Cancelled orders cannot be negative")
    .required("Cancelled orders are required"),
  grossEarningsCents: optionalCents,
  tipsCents: optionalCents,
  reportedExpensesCents: optionalCents,
  notes: notesSchema,
};

function sameDayTimes(value: { startTime?: string; endTime?: string } | undefined): boolean {
  if (!value?.startTime || !value.endTime) {
    return true;
  }

  return value.endTime > value.startTime;
}

const sameDayTest = {
  name: "same-day",
  message:
    "End time must be after start time on the shift date. 00:00 belongs to the next day.",
  test: sameDayTimes,
};

export const createWorkReportSchema = object({
  shiftAssignmentId: string()
    .trim()
    .min(1, "Assignment is required")
    .required("Assignment is required"),
  ...measureFields,
}).test(sameDayTest);

export const updateWorkReportSchema = object(measureFields).test(sameDayTest);

/** Member create/update body — times and minutes are derived on the server. */
const memberMeasureFields = {
  completedOrders: number()
    .integer("Completed orders must be a whole number")
    .min(0, "Completed orders cannot be negative")
    .required("Completed orders are required"),
  cancelledOrders: number()
    .integer("Cancelled orders must be a whole number")
    .min(0, "Cancelled orders cannot be negative")
    .required("Cancelled orders are required"),
  grossEarningsCents: optionalCents,
  notes: notesSchema,
};

export const createMemberWorkReportSchema = object({
  shiftAssignmentId: string()
    .trim()
    .min(1, "Assignment is required")
    .required("Assignment is required"),
  ...memberMeasureFields,
});

export const updateMemberWorkReportSchema = object(memberMeasureFields);

export const memberWorkReportFormSchema = updateMemberWorkReportSchema;

export const rejectWorkReportSchema = object({
  reviewNote: string()
    .trim()
    .min(1, "A rejection reason is required")
    .max(500, "Rejection reason must be 500 characters or less")
    .required("A rejection reason is required"),
});

const reportStatus = optionalQueryString
  .oneOf(
    ["draft", "submitted", "accepted", "rejected"],
    "Status must be draft, submitted, accepted, or rejected",
  )
  .optional();

const paginationFields = {
  page: number().integer().min(1).default(1),
  limit: number().integer().min(1).max(100).default(10),
};

export const memberReportListQuerySchema = object({
  ...paginationFields,
  status: reportStatus,
  from: dateQuery,
  to: dateQuery,
});

export const adminReportListQuerySchema = object({
  ...paginationFields,
  status: reportStatus,
  from: dateQuery,
  to: dateQuery,
  search: optionalQueryString.optional(),
  memberProfileId: optionalQueryString.optional(),
  proxyWorkerId: optionalQueryString.optional(),
  glovoAccountId: optionalQueryString.optional(),
});

export const memberPerformanceQuerySchema = object({
  from: dateQuery,
  to: dateQuery,
  glovoAccountId: optionalQueryString.optional(),
});

export const performanceQuerySchema = memberPerformanceQuerySchema.shape({
  memberProfileId: optionalQueryString.optional(),
  proxyWorkerId: optionalQueryString.optional(),
});

export const workReportIdSchema = object({
  id: string().trim().min(1, "Report id is required").required(),
});

export const workReportFormSchema = updateWorkReportSchema;

export type CreateWorkReportInput = InferType<typeof createWorkReportSchema>;
export type UpdateWorkReportInput = InferType<typeof updateWorkReportSchema>;
export type CreateMemberWorkReportInput = InferType<
  typeof createMemberWorkReportSchema
>;
export type UpdateMemberWorkReportInput = InferType<
  typeof updateMemberWorkReportSchema
>;
export type RejectWorkReportInput = InferType<typeof rejectWorkReportSchema>;
export type MemberReportListQuery = InferType<typeof memberReportListQuerySchema>;
export type AdminReportListQuery = InferType<typeof adminReportListQuerySchema>;
export type MemberPerformanceQuery = InferType<typeof memberPerformanceQuerySchema>;
export type PerformanceQuery = InferType<typeof performanceQuerySchema>;
export type WorkReportFormValues = InferType<typeof workReportFormSchema>;
export type MemberWorkReportFormValues = InferType<
  typeof memberWorkReportFormSchema
>;

export type WorkReportStatusName = "draft" | "submitted" | "accepted" | "rejected";

export type WorkReportMeasures = {
  date: string;
  scheduledStartTime: string;
  scheduledEndTime: string;
  actualStartTime: string;
  actualEndTime: string;
  minutesWorked: number;
  completedOrders: number;
  cancelledOrders: number;
  grossEarningsCents: number | null;
  tipsCents: number | null;
  reportedExpensesCents: number | null;
  notes: string | null;
};

export type MemberWorkReport = WorkReportMeasures & {
  id: string;
  shiftAssignmentId: string;
  glovoAccountLabel: string;
  status: WorkReportStatusName;
  reviewNote: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
};

export type WorkReportRevision = WorkReportMeasures & {
  id: string;
  revisionNumber: number;
  status: WorkReportStatusName;
  reviewNote: string | null;
  createdAt: string;
};

export type MemberWorkReportDetail = MemberWorkReport & {
  revisions: WorkReportRevision[];
};

export type EligibleAssignment = {
  shiftAssignmentId: string;
  date: string;
  startTime: string;
  endTime: string;
  countedHours: number;
  glovoAccountLabel: string;
  reportId: string | null;
  reportStatus: WorkReportStatusName | null;
};

export type AdminWorkReport = MemberWorkReport & {
  assigneeKind: "member" | "proxy";
  memberProfileId: string | null;
  memberName: string | null;
  proxyWorkerId: string | null;
  proxyDisplayName: string | null;
  hourlyRateCents: number | null;
};

export type AdminWorkReportDetail = AdminWorkReport & {
  revisions: WorkReportRevision[];
};

export type PerformanceSummary = {
  totalMinutes: number;
  totalHours: number;
  completedOrders: number;
  cancelledOrders: number;
  grossEarningsCents: number;
  reportsMissingGross: number;
  averageOrdersPerHour: number | null;
  cancellationRate: number | null;
};
