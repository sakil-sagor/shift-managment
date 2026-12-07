import { isValidDateOnly } from "@/lib/madrid-time";
import { InferType, array, number, object, string } from "yup";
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

const optionalDateQuery = optionalQueryString
  .test("real-date", "Enter a valid date", (value) => value === undefined || isValidDateOnly(value))
  .optional();

const idField = string().trim().min(1, "Id is required").required("Id is required");

const basisPoint = number()
  .integer("Shares must be whole basis points")
  .min(0, "Shares cannot be negative")
  .max(10000, "Shares cannot exceed 10000 basis points")
  .required("Share is required");

const centsField = number().integer("Amount must be whole cents").min(0, "Amount cannot be negative");

export const financialRuleListQuerySchema = paginationQuerySchema.shape({
  glovoAccountId: optionalQueryString.optional(),
});

export const createFinancialRuleSchema = object({
  glovoAccountId: idField,
  name: string().trim().min(1, "Name is required").max(120, "Name is too long").required("Name is required"),
  rentalShareBps: basisPoint,
  reserveShareBps: basisPoint,
  maintenanceShareBps: basisPoint,
  remainingShareBps: basisPoint,
  effectiveFrom: dateField,
});

export const financialPeriodListQuerySchema = paginationQuerySchema.shape({
  glovoAccountId: optionalQueryString.optional(),
  status: optionalQueryString
    .oneOf(["open", "calculated", "posted", "voided"], "Status is not valid")
    .optional(),
});

export const createFinancialPeriodSchema = object({
  glovoAccountId: idField,
  startDate: dateField,
  endDate: dateField,
  distributionMethod: string()
    .oneOf(["equal", "hours", "custom"], "Distribution method is not valid")
    .required("Distribution method is required"),
});

export const calculatePeriodSchema = object({
  allocations: array()
    .of(
      object({
        memberProfileId: idField,
        amountCents: centsField.required("Amount is required"),
      }),
    )
    .optional(),
});

export const financeIdSchema = object({
  id: idField,
});

export const fundListQuerySchema = object({
  glovoAccountId: optionalQueryString.optional(),
});

export const ledgerListQuerySchema = paginationQuerySchema.shape({
  glovoAccountId: optionalQueryString.optional(),
  financialPeriodId: optionalQueryString.optional(),
  walletId: optionalQueryString.optional(),
});

export const walletListQuerySchema = paginationQuerySchema.shape({
  search: optionalQueryString.optional(),
});

export const settlementListQuerySchema = paginationQuerySchema.shape({
  walletId: optionalQueryString.optional(),
  status: optionalQueryString.oneOf(["pending", "posted", "voided"], "Status is not valid").optional(),
});

export const createSettlementSchema = object({
  walletId: idField,
  amountCents: number()
    .integer("Amount must be whole cents")
    .positive("Amount must be greater than zero")
    .required("Amount is required"),
  method: string()
    .oneOf(["cash", "bank", "transfer", "other"], "Payment method is not valid")
    .required("Payment method is required"),
  externalReference: string().trim().max(200, "Reference is too long").nullable().optional(),
  notes: string().trim().max(2000, "Notes are too long").nullable().optional(),
});

export const proxyRateListQuerySchema = paginationQuerySchema.shape({
  proxyWorkerId: optionalQueryString.optional(),
});

export const createProxyRateSchema = object({
  proxyWorkerId: idField,
  hourlyRateCents: centsField.required("Hourly rate is required"),
  effectiveFrom: dateField,
});

export const proxyPaymentListQuerySchema = paginationQuerySchema.shape({
  proxyWorkerId: optionalQueryString.optional(),
  status: optionalQueryString.oneOf(["pending", "paid", "voided"], "Status is not valid").optional(),
  glovoAccountId: optionalQueryString.optional(),
});

export const createProxyPaymentSchema = object({
  workReportId: idField,
});

export const expenseListQuerySchema = paginationQuerySchema.shape({
  glovoAccountId: optionalQueryString.optional(),
  from: optionalDateQuery,
  to: optionalDateQuery,
});

export const createExpenseSchema = object({
  glovoAccountId: idField,
  category: string().trim().min(1, "Category is required").max(80, "Category is too long").required(),
  description: string().trim().min(1, "Description is required").max(2000, "Description is too long").required(),
  amountCents: number()
    .integer("Amount must be whole cents")
    .positive("Amount must be greater than zero")
    .required("Amount is required"),
  incurredOn: dateField,
  fundAccountId: string().trim().min(1).nullable().optional(),
  proxyPaymentId: string().trim().min(1).nullable().optional(),
});

export type FinancialRuleListQuery = InferType<typeof financialRuleListQuerySchema>;
export type CreateFinancialRuleInput = InferType<typeof createFinancialRuleSchema>;
export type FinancialPeriodListQuery = InferType<typeof financialPeriodListQuerySchema>;
export type CreateFinancialPeriodInput = InferType<typeof createFinancialPeriodSchema>;
export type CalculatePeriodInput = InferType<typeof calculatePeriodSchema>;
export type FundListQuery = InferType<typeof fundListQuerySchema>;
export type LedgerListQuery = InferType<typeof ledgerListQuerySchema>;
export type WalletListQuery = InferType<typeof walletListQuerySchema>;
export type SettlementListQuery = InferType<typeof settlementListQuerySchema>;
export type CreateSettlementInput = InferType<typeof createSettlementSchema>;
export type ProxyRateListQuery = InferType<typeof proxyRateListQuerySchema>;
export type CreateProxyRateInput = InferType<typeof createProxyRateSchema>;
export type ProxyPaymentListQuery = InferType<typeof proxyPaymentListQuerySchema>;
export type CreateProxyPaymentInput = InferType<typeof createProxyPaymentSchema>;
export type ExpenseListQuery = InferType<typeof expenseListQuerySchema>;
export type CreateExpenseInput = InferType<typeof createExpenseSchema>;
