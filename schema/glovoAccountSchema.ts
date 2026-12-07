import { InferType, object, string } from "yup";
import { paginationQuerySchema } from "@/schema/paginationSchema";

const labelSchema = string()
  .trim()
  .min(1, "Label is required")
  .max(120, "Label is too long");

const loginUsernameSchema = string()
  .trim()
  .min(1, "Login username is required")
  .max(200, "Login username is too long");

const optionalAccountText = (max: number, label: string) =>
  string()
    .trim()
    .max(max, `${label} is too long`)
    .nullable()
    .optional();

export const createGlovoAccountSchema = object({
  label: labelSchema.required("Label is required"),
  loginUsername: loginUsernameSchema.required("Login username is required"),
  password: string()
    .min(1, "Password is required")
    .max(500, "Password is too long")
    .required("Password is required"),
  externalCourierId: optionalAccountText(120, "Courier ID"),
  notes: optionalAccountText(2000, "Notes"),
});

export const updateGlovoAccountSchema = object({
  label: labelSchema.optional(),
  loginUsername: loginUsernameSchema.optional(),
  password: string().max(500, "Password is too long").optional(),
  externalCourierId: optionalAccountText(120, "Courier ID"),
  notes: optionalAccountText(2000, "Notes"),
});

export const glovoAccountStatusSchema = object({
  status: string()
    .oneOf(["active", "inactive"], "Status must be active or inactive")
    .required("Status is required"),
});

export const glovoAccountIdSchema = object({
  id: string().trim().min(1, "Account id is required").required(),
});

export const glovoAccountListQuerySchema = paginationQuerySchema.shape({
  status: string()
    .transform((value: unknown) => {
      if (typeof value !== "string" || value.trim() === "") {
        return undefined;
      }

      return value.trim();
    })
    .oneOf(["active", "inactive"], "Status must be active or inactive")
    .optional(),
});

export type GlovoAccountListQuery = InferType<
  typeof glovoAccountListQuerySchema
>;

const glovoAccountFormFields = {
  label: labelSchema.required("Label is required"),
  loginUsername: loginUsernameSchema.required("Login username is required"),
  externalCourierId: string()
    .trim()
    .max(120, "Courier ID is too long")
    .defined()
    .default(""),
  notes: string().trim().max(2000, "Notes are too long").defined().default(""),
};

export const createGlovoAccountFormSchema = object({
  ...glovoAccountFormFields,
  password: string()
    .min(1, "Password is required")
    .max(500, "Password is too long")
    .required("Password is required"),
});

export const updateGlovoAccountFormSchema = object({
  ...glovoAccountFormFields,
  password: string().max(500, "Password is too long").defined().default(""),
});

export type GlovoAccountFormValues = InferType<
  typeof updateGlovoAccountFormSchema
>;

export type CreateGlovoAccountInput = InferType<typeof createGlovoAccountSchema>;
export type UpdateGlovoAccountInput = InferType<typeof updateGlovoAccountSchema>;
export type GlovoAccountStatusInput = InferType<
  typeof glovoAccountStatusSchema
>;

export type GlovoAccount = {
  id: string;
  label: string;
  externalCourierId: string | null;
  loginUsername: string | null;
  status: "active" | "inactive";
  notes: string | null;
  credentialUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
