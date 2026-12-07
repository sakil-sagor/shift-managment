import { requiresAdmin } from "@api/lib/authHandler";
import { validateInput } from "@api/lib/validateInput";
import {
  createFinancialRuleSchema,
  financialRuleListQuerySchema,
  type CreateFinancialRuleInput,
  type FinancialRuleListQuery,
} from "@/schema/financeSchema";
import { Hono } from "hono";
import { financialRuleService } from "./financialRuleService";

const app = new Hono();

app.get("/", requiresAdmin, async (c) => {
  const query = (await validateInput({
    type: "query",
    schema: financialRuleListQuerySchema,
    data: c.req.query(),
  })) as FinancialRuleListQuery;
  return c.json(await financialRuleService.list(query));
});

app.post("/", requiresAdmin, async (c) => {
  const body = (await validateInput({
    type: "form",
    schema: createFinancialRuleSchema,
    data: await c.req.json(),
  })) as CreateFinancialRuleInput;
  return c.json(await financialRuleService.create(body), 201);
});

export default app;
