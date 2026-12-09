import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  statementDaysQuerySchema,
  statementListQuerySchema,
  statementMemberIdSchema,
  type StatementDaysQuery,
  type StatementListQuery,
} from "@/schema/statementSchema";
import { Hono } from "hono";
import { statementService } from "./statementService";

const statements = new Hono();

statements.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: statementListQuerySchema,
    data: c.req.query(),
  })) as StatementListQuery;

  return c.json(await statementService.list(query));
});

statements.get("/:memberProfileId/days", requiresAdmin, async (c) => {
  const params = (await validateInput({
    type: "param",
    schema: statementMemberIdSchema,
    data: c.req.param(),
  })) as { memberProfileId: string };

  const query = (await validateInput({
    type: "query",
    schema: statementDaysQuerySchema,
    data: c.req.query(),
  })) as StatementDaysQuery;

  return c.json(await statementService.days(params.memberProfileId, query));
});

export default statements;
