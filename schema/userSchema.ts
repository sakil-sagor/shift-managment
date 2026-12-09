import { isValidDateOnly } from "@/lib/madrid-time";
import { InferType, boolean, mixed, number, object, string } from "yup";

// User Schema
export const userSchema = object({
  id: string(),
  name: string().required(),
  email: string().email().required(),
  emailVerified: boolean().nullable(),
  image: string().nullable(),
  banned: boolean().nullable(),
  role: string()
    .nullable()
    .oneOf(["admin", "user", "member", "proxy_worker"]),
  totalPoints: number().optional(),
  banReason: string().nullable(),
  banExpires: mixed().nullable(),
  createdAt: mixed(),
  updatedAt: mixed(),
});

export type User = InferType<typeof userSchema>;

const dateField = string()
  .trim()
  .required("Date is required")
  .test("real-date", "Enter a valid date", (value) => {
    return typeof value === "string" && isValidDateOnly(value);
  });

export const userMatrixQuerySchema = object({
  from: dateField,
  to: dateField,
  tab: string()
    .oneOf(["completed", "upcoming"], "Tab must be completed or upcoming")
    .default("completed"),
  page: number().integer().min(1).default(1),
  limit: number().integer().min(1).max(100).default(10),
}).test("order", "The start date must be on or before the end date.", (value) => {
  if (!value?.from || !value?.to) {
    return true;
  }

  return value.from <= value.to;
});

export type UserMatrixQuery = InferType<typeof userMatrixQuerySchema>;

export type UserMatrixTab = "completed" | "upcoming";

export type UserMatrixRow = {
  id: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  hours: number;
  incomeCents: number | null;
  kind: UserMatrixTab;
  assignmentStatus: string;
  reportStatus: string | null;
  glovoAccountLabel: string;
};

export type UserMatrixResponse = {
  data: UserMatrixRow[];
  meta: { page: number; limit: number; total: number };
  profile: {
    memberProfileId: string | null;
    proxyWorkerId: string | null;
  };
};

export const proxyWorkSummaryQuerySchema = object({
  from: dateField,
  to: dateField,
  page: number().integer().min(1).default(1),
  limit: number().integer().min(1).max(100).default(20),
}).test("order", "The start date must be on or before the end date.", (value) => {
  if (!value?.from || !value?.to) {
    return true;
  }

  return value.from <= value.to;
});

export type ProxyWorkSummaryQuery = InferType<typeof proxyWorkSummaryQuerySchema>;

export type ProxyPaymentDisplayStatus = "paid" | "unpaid";

export type ProxyWorkSummaryRow = {
  id: string;
  date: string;
  hours: number;
  incomeCents: number | null;
  completedOrders: number | null;
  averageOrdersPerHour: number | null;
  paymentStatus: ProxyPaymentDisplayStatus;
};

export type ProxyWorkSummaryTotals = {
  totalIncomeCents: number;
  totalOrders: number;
  totalHours: number;
  averageOrdersPerHour: number | null;
  paidCount: number;
  unpaidCount: number;
  paidIncomeCents: number;
  unpaidIncomeCents: number;
};

export type ProxyWorkSummaryResponse = {
  data: ProxyWorkSummaryRow[];
  meta: { page: number; limit: number; total: number };
  totals: ProxyWorkSummaryTotals;
};
