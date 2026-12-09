import { isValidDateOnly } from "@/lib/madrid-time";
import { InferType, object, string } from "yup";
import { paginationQuerySchema } from "@/schema/paginationSchema";

const optionalQueryString = string().transform((value: unknown) => {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
});

const dateField = string()
  .trim()
  .required("Date is required")
  .test("real-date", "Enter a valid date", (value) => {
    return typeof value === "string" && isValidDateOnly(value);
  });

const rangeOrderTest = {
  name: "order",
  message: "The start date must be on or before the end date.",
  test: (value: { from?: string; to?: string } | undefined) => {
    if (!value?.from || !value?.to) {
      return true;
    }

    return value.from <= value.to;
  },
};

export const statementListQuerySchema = paginationQuerySchema
  .shape({
    from: dateField,
    to: dateField,
    glovoAccountId: optionalQueryString.optional(),
  })
  .test(rangeOrderTest);

export const statementDaysQuerySchema = object({
  from: dateField,
  to: dateField,
  glovoAccountId: optionalQueryString.optional(),
}).test(rangeOrderTest);

export const statementMemberIdSchema = object({
  memberProfileId: string().trim().min(1, "Id is required").required("Id is required"),
});

export type StatementListQuery = InferType<typeof statementListQuerySchema>;
export type StatementDaysQuery = InferType<typeof statementDaysQuerySchema>;

export type StatementMemberRow = {
  memberProfileId: string;
  name: string;
  totalHours: number;
  totalIncomeCents: number;
  totalOrders: number;
  avgOrdersPerHour: number | null;
};

export type StatementDayRow = {
  date: string;
  hours: number;
  incomeCents: number;
  orders: number;
  avgOrdersPerHour: number | null;
};

export type StatementDaysResponse = {
  memberProfileId: string;
  name: string;
  days: StatementDayRow[];
};
