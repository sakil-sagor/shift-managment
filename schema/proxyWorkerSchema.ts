import { InferType, object, string } from "yup";
import { paginationQuerySchema } from "@/schema/paginationSchema";

const optionalQueryString = string().transform((value: unknown) => {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
});

const displayNameSchema = string()
  .trim()
  .min(1, "Name is required")
  .max(120, "Name is too long");

const optionalText = (max: number, label: string) =>
  string()
    .trim()
    .max(max, `${label} is too long`)
    .nullable()
    .optional()
    .transform((value: unknown) => {
      if (value === undefined) {
        return undefined;
      }

      if (value === null) {
        return null;
      }

      if (typeof value !== "string") {
        return value;
      }

      const trimmed = value.trim();
      return trimmed.length === 0 ? null : trimmed;
    });

export const proxyWorkerListQuerySchema = paginationQuerySchema.shape({
  status: optionalQueryString
    .oneOf(["active", "inactive"], "Status must be active or inactive")
    .optional(),
});

export const createProxyWorkerSchema = object({
  displayName: displayNameSchema.required("Name is required"),
  phone: optionalText(40, "Phone"),
  notes: optionalText(2000, "Notes"),
});

export const updateProxyWorkerSchema = object({
  displayName: displayNameSchema.optional(),
  phone: optionalText(40, "Phone"),
  notes: optionalText(2000, "Notes"),
});

export const proxyWorkerStatusSchema = object({
  status: string()
    .oneOf(["active", "inactive"], "Status must be active or inactive")
    .required("Status is required"),
});

export const proxyWorkerIdSchema = object({
  id: string().trim().min(1, "Proxy worker id is required").required(),
});

export type ProxyWorkerListQuery = InferType<typeof proxyWorkerListQuerySchema>;
export type CreateProxyWorkerInput = InferType<typeof createProxyWorkerSchema>;
export type UpdateProxyWorkerInput = InferType<typeof updateProxyWorkerSchema>;
export type ProxyWorkerStatusInput = InferType<typeof proxyWorkerStatusSchema>;

export type ProxyWorker = {
  id: string;
  displayName: string;
  phone: string | null;
  notes: string | null;
  status: "active" | "inactive";
  createdAt: string;
  updatedAt: string;
};
