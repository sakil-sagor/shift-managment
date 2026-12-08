import { InferType, object, string } from "yup";
import { paginationQuerySchema } from "@/schema/paginationSchema";

const optionalQueryString = string().transform((value: unknown) => {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
});

export const PEOPLE_ROLES = [
  "user",
  "member",
  "proxy_worker",
  "admin",
] as const;

export type PeopleRole = (typeof PEOPLE_ROLES)[number];

export const peopleListQuerySchema = paginationQuerySchema.shape({
  role: optionalQueryString
    .oneOf([...PEOPLE_ROLES], "Invalid role filter")
    .optional(),
  status: optionalQueryString
    .oneOf(["active", "banned"], "Status must be active or banned")
    .optional(),
});

export const peopleUserIdSchema = object({
  userId: string().trim().min(1, "User id is required").required(),
});

export const changePeopleRoleSchema = object({
  role: string()
    .oneOf([...PEOPLE_ROLES], "Invalid role")
    .required("Role is required"),
});

export type PeopleListQuery = InferType<typeof peopleListQuerySchema>;
export type ChangePeopleRoleInput = InferType<typeof changePeopleRoleSchema>;

export type PeopleAccountStatus = "active" | "banned";

export type PeoplePerson = {
  id: string;
  userId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  role: PeopleRole;
  accountStatus: PeopleAccountStatus;
  createdAt: string;
  memberProfileId: string | null;
  proxyWorkerId: string | null;
  linked: boolean;
  memberStatus: "active" | "inactive" | null;
  proxyStatus: "active" | "inactive" | null;
};
