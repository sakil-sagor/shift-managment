import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  auditLogIdSchema,
  auditLogListQuerySchema,
  type AuditLogListQuery,
} from "@/schema/auditLogSchema";
import { Hono } from "hono";
import { auditLogService } from "./auditLogService";

const app = new Hono();

app.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: auditLogListQuerySchema,
    data: c.req.query(),
  })) as AuditLogListQuery;

  return c.json(await auditLogService.list(query));
});

app.get("/:id", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: auditLogIdSchema,
    data: c.req.param(),
  })) as { id: string };

  return c.json(await auditLogService.get(params.id));
});

export default app;
