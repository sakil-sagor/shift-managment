import { isValidDateOnly } from "@/lib/madrid-time";
import { InferType, number, object, string } from "yup";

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

export const auditLogListQuerySchema = object({
  page: number().integer().min(1).default(1),
  limit: number().integer().min(1).max(100).default(10),
  search: optionalQueryString.max(200, "Search is too long").optional(),
  actorUserId: optionalQueryString.max(200, "Actor is too long").optional(),
  action: optionalQueryString.max(80, "Action is too long").optional(),
  entityType: optionalQueryString.max(80, "Entity type is too long").optional(),
  glovoAccountId: optionalQueryString.max(200, "Glovo account is too long").optional(),
  from: dateQuery,
  to: dateQuery,
});

export const auditLogIdSchema = object({
  id: string().trim().min(1, "Audit log id is required").max(200, "Audit log id is too long").required(),
});

export type AuditLogListQuery = InferType<typeof auditLogListQuerySchema>;
