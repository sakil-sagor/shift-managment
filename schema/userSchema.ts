import { InferType, object, string, boolean, mixed, number } from "yup";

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
