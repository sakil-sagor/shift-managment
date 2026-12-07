import { Context, Next } from "hono";
import { getSession } from "@/lib/auth";

export const requiresAuth = async (c: Context, next: Next) => {
  const session = await getSession();

  if (!session) {
    return c.json({ message: "Unauthorized" }, 401);
  }

  return next();
};

export const requiresAdmin = async (c: Context, next: Next) => {
  const session = await getSession();

  if (!session) {
    return c.json({ message: "Unauthorized" }, 401);
  }

  if (session.user.role !== "admin") {
    return c.json({ message: "Forbidden" }, 403);
  }

  return next();
};
