import { isValidDateOnly } from "@/lib/madrid-time";
import { InferType, number, object, string } from "yup";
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
  .test("real-date", "Enter a valid date", (value) => isValidDateOnly(value));

const idField = string().trim().min(1, "Id is required").required("Id is required");

const centsField = number().integer("Amount must be whole cents").min(0, "Amount cannot be negative");

export const financeIdSchema = object({
  id: idField,
});

export const fundListQuerySchema = object({
  glovoAccountId: optionalQueryString.optional(),
});

export const ledgerListQuerySchema = paginationQuerySchema.shape({
  glovoAccountId: optionalQueryString.optional(),
});

export const proxyRateListQuerySchema = paginationQuerySchema.shape({
  proxyWorkerId: optionalQueryString.optional(),
});

export const createProxyRateSchema = object({
  proxyWorkerId: idField,
  hourlyRateCents: centsField.required("Hourly rate is required"),
  effectiveFrom: dateField,
});

const optionalDateQuery = optionalQueryString
  .test("real-date", "Enter a valid date", (value) => value === undefined || isValidDateOnly(value))
  .optional();

export const proxyPaymentListQuerySchema = paginationQuerySchema.shape({
  proxyWorkerId: optionalQueryString.optional(),
  status: optionalQueryString.oneOf(["pending", "paid", "voided"], "Status is not valid").optional(),
  glovoAccountId: optionalQueryString.optional(),
  from: optionalDateQuery,
  to: optionalDateQuery,
});

export const createProxyPaymentSchema = object({
  workReportId: idField,
});

export type FundListQuery = InferType<typeof fundListQuerySchema>;
export type LedgerListQuery = InferType<typeof ledgerListQuerySchema>;
export type ProxyRateListQuery = InferType<typeof proxyRateListQuerySchema>;
export type CreateProxyRateInput = InferType<typeof createProxyRateSchema>;
export type ProxyPaymentListQuery = InferType<typeof proxyPaymentListQuerySchema>;
export type CreateProxyPaymentInput = InferType<typeof createProxyPaymentSchema>;
