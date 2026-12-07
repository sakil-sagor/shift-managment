import { isMondayDate, isValidDateOnly, normalizeTime } from "@/lib/madrid-time";
import { InferType, number, object, string } from "yup";

const dateOnlySchema = string()
  .trim()
  .matches(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .test("real-date", "Enter a valid date", (value) => {
    return typeof value === "string" && isValidDateOnly(value);
  });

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

export const scheduleListQuerySchema = object({
  page: number().integer().min(1).default(1),
  limit: number().integer().min(1).max(100).default(10),
  search: optionalQueryString
    .test("week-start", "Week start must be YYYY-MM-DD", (value) => {
      if (value === undefined) {
        return true;
      }

      return /^\d{4}-\d{2}-\d{2}$/.test(value) && isValidDateOnly(value);
    })
    .optional(),
  status: optionalQueryString
    .oneOf(
      ["draft", "published", "closed"],
      "Status must be draft, published, or closed",
    )
    .optional(),
});

export const createScheduleSchema = object({
  weekStart: dateOnlySchema
    .required("Week start is required")
    .test("monday", "Week start must be a Monday", (value) => {
      return typeof value === "string" && isMondayDate(value);
    }),
});

export const scheduleIdSchema = object({
  id: string().trim().min(1, "Schedule id is required").required(),
});

export const scheduleShiftParamsSchema = object({
  id: string().trim().min(1, "Schedule id is required").required(),
  shiftId: string().trim().min(1, "Shift id is required").required(),
});

export const createShiftSchema = object({
  glovoAccountId: string()
    .trim()
    .min(1, "Glovo account is required")
    .required("Glovo account is required"),
  date: dateOnlySchema.required("Date is required"),
  startTime: timeSchema.required("Start time is required"),
  endTime: timeSchema.required("End time is required"),
});

export const updateShiftSchema = createShiftSchema.shape({
  status: string()
    .oneOf(["scheduled", "cancelled"], "Status must be scheduled or cancelled")
    .required("Status is required"),
});

export const createScheduleFormSchema = createScheduleSchema;

export const shiftFormSchema = updateShiftSchema;

export type ScheduleListQuery = InferType<typeof scheduleListQuerySchema>;
export type CreateScheduleInput = InferType<typeof createScheduleSchema>;
export type CreateShiftInput = InferType<typeof createShiftSchema>;
export type UpdateShiftInput = InferType<typeof updateShiftSchema>;
export type ShiftFormValues = InferType<typeof shiftFormSchema>;

export type ScheduleStatus = "draft" | "published" | "closed";
export type ShiftRecordStatus = "scheduled" | "cancelled";

export type ScheduleSummary = {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: ScheduleStatus;
  shiftCount: number;
  accountCount: number;
  publishedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ScheduleShift = {
  id: string;
  scheduleWeekId: string;
  glovoAccountId: string;
  glovoAccountLabel: string;
  glovoAccountStatus: "active" | "inactive";
  startsAt: string;
  endsAt: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  status: ShiftRecordStatus;
  createdAt: string;
  updatedAt: string;
};

export type ScheduleDetail = ScheduleSummary & {
  shifts: ScheduleShift[];
};
