import { InferType, number, object, string } from "yup";
import { paginationQuerySchema } from "@/schema/paginationSchema";

const optionalQueryString = string().transform((value: unknown) => {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
});

const idField = string().trim().min(1, "Id is required").required("Id is required");

const monthField = string()
  .trim()
  .matches(/^\d{4}-\d{2}$/, "Month must be YYYY-MM")
  .required("Month is required");

export const memberFundListQuerySchema = paginationQuerySchema.shape({
  month: optionalQueryString
    .matches(/^\d{4}-\d{2}$/, "Month must be YYYY-MM")
    .optional(),
  memberProfileId: optionalQueryString.optional(),
});

export const createMemberFundSchema = object({
  memberProfileId: idField,
  amountCents: number()
    .integer("Amount must be whole cents")
    .positive("Amount must be greater than zero")
    .required("Amount is required"),
  month: monthField,
});

export const createMemberFundFormSchema = object({
  memberProfileId: string().trim().min(1, "Member is required").required("Member is required"),
  amountEuros: string()
    .trim()
    .matches(/^\d+(\.\d{1,2})?$/, "Enter euros with up to two decimal places")
    .required("Amount is required")
    .test("positive", "Amount must be greater than zero", (value) => {
      if (!value) {
        return false;
      }

      return Number(value) > 0;
    }),
  month: monthField,
});

export type MemberFundListQuery = InferType<typeof memberFundListQuerySchema>;
export type CreateMemberFundInput = InferType<typeof createMemberFundSchema>;
export type CreateMemberFundFormValues = InferType<typeof createMemberFundFormSchema>;

export type MemberFundEntry = {
  id: string;
  memberProfileId: string;
  memberName: string;
  amountCents: number;
  month: string;
  createdAt: string;
  updatedAt: string;
};
