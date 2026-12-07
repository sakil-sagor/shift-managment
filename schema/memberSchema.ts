import { InferType, object, string } from "yup";

const nameSchema = string()
  .trim()
  .min(1, "Name is required")
  .max(120, "Name is too long");

const emailSchema = string()
  .trim()
  .email("Invalid email")
  .max(200, "Email is too long");

const passwordSchema = string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password is too long");

const optionalMemberText = (max: number, label: string) =>
  string()
    .trim()
    .max(max, `${label} is too long`)
    .nullable()
    .optional();

export const createMemberSchema = object({
  name: nameSchema.required("Name is required"),
  email: emailSchema.required("Email is required"),
  password: passwordSchema.required("Password is required"),
  phone: optionalMemberText(40, "Phone"),
  notes: optionalMemberText(2000, "Notes"),
});

export const updateMemberSchema = object({
  name: nameSchema.optional(),
  phone: optionalMemberText(40, "Phone"),
  notes: optionalMemberText(2000, "Notes"),
});

export const memberStatusSchema = object({
  status: string()
    .oneOf(["active", "inactive"], "Status must be active or inactive")
    .required("Status is required"),
});

export const memberIdSchema = object({
  id: string().trim().min(1, "Member id is required").required(),
});

const memberFormFields = {
  name: nameSchema.required("Name is required"),
  phone: string().trim().max(40, "Phone is too long").defined().default(""),
  notes: string().trim().max(2000, "Notes are too long").defined().default(""),
};

export const createMemberFormSchema = object({
  ...memberFormFields,
  email: emailSchema.required("Email is required"),
  password: passwordSchema.required("Password is required"),
});

export const updateMemberFormSchema = object(memberFormFields);

export type CreateMemberFormValues = InferType<typeof createMemberFormSchema>;
export type UpdateMemberFormValues = InferType<typeof updateMemberFormSchema>;

export type CreateMemberInput = InferType<typeof createMemberSchema>;
export type UpdateMemberInput = InferType<typeof updateMemberSchema>;
export type MemberStatusInput = InferType<typeof memberStatusSchema>;

export type Member = {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  status: "active" | "inactive";
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};
